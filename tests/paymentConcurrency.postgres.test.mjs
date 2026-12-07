import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import pg from "pg";
import pool from "../server/config/db.js";
import { ensureAdminSchema } from "../server/scripts/initAdminDb.js";
import { createCashfreeOrder, receiveCashfreeWebhook } from "../server/controllers/orderController.js";
import { recoverPayments, paymentRecoveryJob } from "../server/services/paymentRecovery.js";

test("real PostgreSQL concurrent checkout and missed-payment recovery", {
  skip: process.env.PAYMENT_POSTGRES_TEST !== "true", timeout: 60000,
}, async (t) => {
  const schema = "payment_test_" + crypto.randomBytes(8).toString("hex");
  const db = new pg.Pool({
    host: "127.0.0.1",
    port: 55439,
    user: "payment_test",
    database: "postgres",
    ssl: false,
    max: 12,
    options: `-c search_path=${schema} -c statement_timeout=10000`,
  });
  const query = db.query.bind(db);
  t.mock.method(pool, "query", query);
  t.mock.method(pool, "connect", db.connect.bind(db));

  process.env.ADMIN_EMAIL = "";
  process.env.ADMIN_EMAILS = "";
  process.env.CASHFREE_ENV = "sandbox";
  process.env.CASHFREE_KEY_ID = "TEST_SANDBOX_ID";
  process.env.CASHFREE_KEY_SECRET = "cfsk_ma_test_isolated_secret";
  process.env.CASHFREE_WEBHOOK_SECRET = "isolated-webhook";
  process.env.ONLINE_PAYMENTS_ENABLED = "true";
  process.env.RESEND_API_KEY = "";

  const payments = new Map();
  let gatewayCalls = 0;
  let gatewayFailure = false;

  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const target = String(url);
    if (target.endsWith("/orders") && (!init.method || init.method === "POST")) {
      await new Promise((resolve) => setTimeout(resolve, 30));
      const payload = JSON.parse(init.body || "{}");
      const id = payload.order_id || "cf_order_" + ++gatewayCalls;
      gatewayCalls++;
      payments.set(id, []);
      return new Response(
        JSON.stringify({
          cf_order_id: id,
          order_id: id,
          payment_session_id: `session_${id}`,
          order_amount: payload.order_amount,
          order_currency: payload.order_currency || "INR",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (target.includes("/orders/") && target.endsWith("/payments")) {
      if (gatewayFailure) throw new Error("Simulated gateway outage");
      const parts = target.split("/");
      const id = parts[parts.length - 2];
      return new Response(JSON.stringify(payments.get(id) || []), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (target.includes("/orders/")) {
      if (gatewayFailure) throw new Error("Simulated gateway outage");
      const id = target.split("/").pop();
      const list = payments.get(id) || [];
      const paid = list.some((p) => p.payment_status === "SUCCESS");
      return new Response(
        JSON.stringify({
          order_id: id,
          order_status: paid ? "PAID" : "ACTIVE",
          order_amount: 600,
          order_currency: "INR",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    throw new Error(`Unexpected fetch URL in concurrency test: ${target}`);
  });

  const invoke = async (handler, request) => {
    const result = { code: 200 };
    const response = {
      status(code) { result.code = code; return this; },
      json(data) { result.data = data; return this; },
      sendStatus(code) { result.code = code; return this; },
    };
    await handler(request, response);
    return result;
  };

  const buyer = (id, variants = [1]) => ({
    user: { id },
    body: {
      fullName: "Test Buyer",
      email: "buyer@example.invalid",
      phone: "9876543210",
      address: "12 Test Road",
      city: "Mumbai",
      state: "Maharashtra",
      pincode: "400001",
      items: variants.map((variantId) => ({ variantId, quantity: 1 })),
    },
  });

  const reset = async (stock) => {
    await query("TRUNCATE order_items, orders RESTART IDENTITY");
    await query("UPDATE product_variants SET stock = $1", [stock]);
    payments.clear();
    gatewayCalls = 0;
  };

  const captured = (orderId) => ({
    cf_payment_id: "cf_pay_" + orderId,
    order_id: orderId,
    payment_currency: "INR",
    payment_amount: 600,
    payment_status: "SUCCESS",
    payment_group: "upi",
  });

  const notify = async (payment) => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = Buffer.from(
      JSON.stringify({
        type: "PAYMENT_SUCCESS_WEBHOOK",
        data: {
          order: { order_id: payment.order_id, order_amount: payment.payment_amount, order_currency: "INR" },
          payment,
        },
      })
    );
    const signature = crypto
      .createHmac("sha256", process.env.CASHFREE_WEBHOOK_SECRET)
      .update(`${timestamp}${body.toString("utf8")}`)
      .digest("base64");
    return invoke(receiveCashfreeWebhook, {
      body,
      get(header) {
        const key = String(header || "").toLowerCase();
        if (key === "x-webhook-timestamp") return timestamp;
        if (key === "x-webhook-signature") return signature;
        return undefined;
      },
    });
  };

  try {
    await query(`CREATE SCHEMA ${schema}`);
    await query(`
      CREATE TABLE users (id SERIAL PRIMARY KEY, full_name TEXT, email TEXT, password_hash TEXT, phone TEXT,
        address TEXT, city TEXT, state TEXT, pincode TEXT);
      CREATE TABLE products (id SERIAL PRIMARY KEY, name TEXT, image_url TEXT);
      CREATE TABLE product_variants (id SERIAL PRIMARY KEY, product_id INT, size_ml INT, price NUMERIC(10,2), stock INT, active BOOLEAN DEFAULT true);
      CREATE TABLE orders (id SERIAL PRIMARY KEY, order_number VARCHAR(50) UNIQUE, user_id INT, customer_name TEXT,
        customer_email TEXT, customer_phone TEXT, shipping_address TEXT, city TEXT, state TEXT, pincode TEXT,
        order_notes TEXT, subtotal NUMERIC(10,2), shipping_fee NUMERIC(10,2), total_amount NUMERIC(10,2),
        payment_method TEXT, order_status TEXT, created_at TIMESTAMPTZ DEFAULT NOW());
      CREATE TABLE order_items (id SERIAL PRIMARY KEY, order_id INT REFERENCES orders, product_id INT,
        product_name TEXT, size_ml INT, price NUMERIC(10,2), quantity INT, image_url TEXT);
      INSERT INTO users (id,email) VALUES (1,'one@example.invalid'), (2,'two@example.invalid'), (3,'three@example.invalid');
      INSERT INTO products VALUES (1,'Fixture fragrance',NULL), (2,'Second fragrance',NULL);
      INSERT INTO product_variants VALUES (1,1,5,600,1,true), (2,2,5,600,1,true);
    `);
    await ensureAdminSchema();

    await t.test("two buyers competing for the last vial get exactly one reservation", async () => {
      const results = await Promise.all([invoke(createCashfreeOrder, buyer(1)), invoke(createCashfreeOrder, buyer(2))]);
      assert.deepEqual(results.map((r) => r.code).sort(), [200, 400]);
      assert.equal((await query("SELECT count(*) FROM orders")).rows[0].count, "1");
      assert.equal(gatewayCalls, 1);
    });

    await t.test("simultaneous Pay clicks reuse one store and gateway order", async () => {
      await reset(1);
      const results = await Promise.all([invoke(createCashfreeOrder, buyer(1)), invoke(createCashfreeOrder, buyer(1))]);
      assert.deepEqual(results.map((r) => r.code), [200, 200]);
      assert.equal(results[0].data.orderId, results[1].data.orderId);
      assert.equal(gatewayCalls, 1);
    });

    await t.test("opposite basket order does not deadlock", async () => {
      await reset(2);
      const results = await Promise.all([
        invoke(createCashfreeOrder, buyer(1, [1, 2])),
        invoke(createCashfreeOrder, buyer(2, [2, 1])),
      ]);
      assert.deepEqual(results.map((r) => r.code), [200, 200]);
    });

    await t.test("missed notification is recovered once even while a webhook arrives", async () => {
      await reset(1);
      const checkout = await invoke(createCashfreeOrder, buyer(1));
      const payment = captured(checkout.data.orderId);
      payments.set(payment.order_id, [payment]);
      await query("UPDATE orders SET confirmation_email_sent = true");
      await Promise.all([recoverPayments(), recoverPayments(), notify(payment)]);
      const order = (await query("SELECT * FROM orders")).rows[0];
      assert.equal(order.payment_status, "Paid");
      assert.equal(order.cashfree_payment_id, payment.cf_payment_id);
      assert.equal((await query("SELECT stock FROM product_variants WHERE id=1")).rows[0].stock, 0);
      assert.equal((await query("SELECT count(*) FROM orders")).rows[0].count, "1");
    });

    await t.test("gateway outage remains retryable and later recovers", async () => {
      await reset(1);
      const checkout = await invoke(createCashfreeOrder, buyer(1));
      payments.set(checkout.data.orderId, [captured(checkout.data.orderId)]);
      gatewayFailure = true;
      assert.equal((await recoverPayments()).errors, 1);
      assert.equal((await query("SELECT payment_status FROM orders")).rows[0].payment_status, "Pending");
      gatewayFailure = false;
      await query("UPDATE orders SET payment_check_after = NOW(), confirmation_email_sent = true");
      assert.equal((await recoverPayments()).errors, 0);
      assert.equal((await query("SELECT payment_status FROM orders")).rows[0].payment_status, "Paid");
    });

    await t.test("late payment after another buyer takes stock requires review", async () => {
      await reset(1);
      const first = await invoke(createCashfreeOrder, buyer(1));
      await query("UPDATE orders SET payment_hold_until = NOW() - interval '1 minute'");
      const second = await invoke(createCashfreeOrder, buyer(2));
      assert.equal(second.code, 200);
      await query("UPDATE orders SET confirmation_email_sent = true");
      await notify(captured(first.data.orderId));
      assert.equal(
        (await query("SELECT order_status FROM orders WHERE cashfree_order_id=$1", [first.data.orderId])).rows[0].order_status,
        "Stock review"
      );
      assert.equal((await query("SELECT stock FROM product_variants WHERE id=1")).rows[0].stock, 1);
    });

    await t.test("scheduler rejects missing credentials", async () => {
      process.env.CRON_SECRET = "isolated-job-secret";
      assert.equal((await invoke(paymentRecoveryJob, { get: () => undefined })).code, 401);
    });

    await t.test("recovery leaves live orders untouched when using sandbox keys", async () => {
      await reset(1);
      const checkout = await invoke(createCashfreeOrder, buyer(1));
      payments.set(checkout.data.orderId, [captured(checkout.data.orderId)]);
      await query("UPDATE orders SET payment_mode = 'live'");
      assert.equal((await recoverPayments()).checked, 0);
      assert.equal((await query("SELECT payment_status FROM orders")).rows[0].payment_status, "Pending");
    });
  } finally {
    await query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await db.end();
  }
});
