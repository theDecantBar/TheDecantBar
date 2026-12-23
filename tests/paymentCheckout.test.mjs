import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import pool from "../server/config/db.js";
import {
  createCashfreeOrder,
  createCodOrder,
  receiveCashfreeWebhook,
  retrySavedPayment,
  verifyPaymentAndCreateOrder,
  checkAdminPayment,
} from "../server/controllers/orderController.js";
import { getCashfreeConfig, validateCashfreeUrls } from "../server/services/cashfreeService.js";

function mockJsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

test("getCashfreeConfig supports sandbox and production, rejects invalid env, and blocks credential mismatch", () => {
  process.env.CASHFREE_KEY_ID = "CF_CLIENT_ID";
  process.env.CASHFREE_KEY_SECRET = "CF_CLIENT_SECRET";
  process.env.CASHFREE_ENV = "sandbox";

  const sandboxCfg = getCashfreeConfig();
  assert.equal(sandboxCfg.environment, "sandbox");
  assert.equal(sandboxCfg.paymentMode, "test");
  assert.equal(sandboxCfg.baseUrl, "https://sandbox.cashfree.com/pg");

  process.env.CASHFREE_ENV = "production";
  const prodCfg = getCashfreeConfig();
  assert.equal(prodCfg.environment, "production");
  assert.equal(prodCfg.paymentMode, "live");
  assert.equal(prodCfg.baseUrl, "https://api.cashfree.com/pg");

  process.env.CASHFREE_ENV = "staging";
  assert.throws(() => getCashfreeConfig(), /Invalid CASHFREE_ENV/i);

  process.env.CASHFREE_ENV = "production";
  process.env.CASHFREE_KEY_ID = "TEST_12345";
  assert.throws(() => getCashfreeConfig(), /Sandbox credentials cannot be used/i);

  process.env.CASHFREE_KEY_ID = "CF_CLIENT_ID";
  process.env.CASHFREE_ENV = "sandbox";

  assert.throws(
    () =>
      validateCashfreeUrls({
        returnUrl: "http://localhost:5173/checkout?cf_order_id={order_id}",
        environment: "production",
      }),
    /HTTPS/i
  );
  assert.doesNotThrow(() =>
    validateCashfreeUrls({
      returnUrl: "https://thedecantbar.com/checkout?cf_order_id={order_id}",
      notifyUrl: "https://api.thedecantbar.com/api/orders/cashfree-webhook",
      environment: "production",
    })
  );
});

test("checkout saves server-priced basket, creates Cashfree Sandbox session, prevents duplicates, and blocks COD", async (t) => {
  process.env.ONLINE_PAYMENTS_ENABLED = "true";
  process.env.CASHFREE_KEY_ID = "test-client-id";
  process.env.CASHFREE_KEY_SECRET = "test-client-secret";
  process.env.CASHFREE_ENV = "sandbox";

  let order;
  let savedItem;
  let committed = false;
  let gatewayCreateCalls = 0;

  t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.ok(String(url).startsWith("https://sandbox.cashfree.com/pg/orders"));
    if (opts?.method === "POST") {
      assert.ok(savedItem);
      gatewayCreateCalls++;
      const body = JSON.parse(opts.body);
      assert.equal(body.order_amount, 600);
      assert.equal(body.order_currency, "INR");
      return mockJsonResponse({
        order_id: body.order_id,
        order_status: "ACTIVE",
        payment_session_id: "session_sandbox_123",
      });
    }
    if (String(url).endsWith("/payments")) {
      return mockJsonResponse([]);
    }
    return mockJsonResponse({
      order_id: order.cashfree_order_id,
      order_status: "ACTIVE",
      payment_session_id: "session_sandbox_123",
    });
  });

  const client = {
    release() {},
    async query(sql, values) {
      const rows = (result) => ({ rows: result });
      if (sql === "COMMIT") committed = true;
      if (sql.startsWith("SELECT * FROM orders")) return rows(order ? [order] : []);
      if (sql.includes("SELECT pv.id")) {
        return rows([
          { id: 3, product_id: 9, size_ml: 5, price: "600", product_name: "Test scent" },
        ]);
      }
      if (sql.startsWith("SELECT stock")) return rows([{ stock: 1 }]);
      if (sql.startsWith("SELECT price, active")) return rows([{ price: "600", active: true }]);
      if (sql.includes("INSERT INTO orders")) {
        assert.equal(values[5], "12 Test Road");
        assert.equal(values[12], 600);
        assert.match(sql, /Awaiting payment/);
        order = {
          id: 1,
          order_status: "Awaiting payment",
          payment_mode: "test",
          order_number: values[0],
          subtotal: 600,
          shipping_fee: 0,
          total_amount: 600,
          cashfree_order_id: null,
          payment_session_id: null,
        };
        return rows([order]);
      }
      if (sql.includes("UPDATE orders") && sql.includes("cashfree_order_id = $1")) {
        order.cashfree_order_id = values[0];
        order.payment_session_id = values[1];
        return rows([]);
      }
      if (sql.startsWith("SELECT variant_id, quantity")) {
        return rows([{ variant_id: 3, quantity: 1 }]);
      }
      if (sql.startsWith("SELECT active")) return rows([{ active: true }]);
      if (sql.includes("SUM(i.quantity)")) {
        return rows([{ units: values[1] === 1 ? 0 : savedItem ? 1 : 0 }]);
      }
      if (sql.includes("INSERT INTO order_items")) savedItem = values;
      return rows([]);
    },
  };
  t.mock.method(pool, "connect", async () => client);

  const req = {
    user: { id: 4 },
    get: () => "http://localhost:5173",
    body: {
      fullName: "Test Buyer",
      email: "test@example.com",
      phone: "9876543210",
      address: "12 Test Road",
      city: "Mumbai",
      state: "Maharashtra",
      pincode: "400001",
      total: 1,
      items: [{ variantId: 3, quantity: 1, price: 1 }],
    },
  };
  const res = {
    code: 200,
    status(code) {
      this.code = code;
      return this;
    },
    json(data) {
      this.data = data;
    },
  };

  await createCashfreeOrder(req, res);
  assert.equal(res.code, 200);
  assert.equal(committed, true);
  assert.equal(res.data.amount, 60000);
  assert.equal(res.data.environment, "sandbox");
  assert.equal(res.data.paymentSessionId, "session_sandbox_123");
  assert.deepEqual(savedItem.slice(1, 8), [3, 9, "Test scent", 5, "sample", 600, 1]);

  // Rapid duplicate request reuses existing order & session without calling Cashfree create again
  await createCashfreeOrder(req, res);
  assert.equal(gatewayCreateCalls, 1);
  assert.equal(res.data.orderNumber, order.order_number);

  await createCodOrder({ ...req, user: { id: 5 } }, res);
  assert.equal(res.code, 400);
});

for (const confirmationPath of ["customer returns", "customer closes checkout"]) {
  test(`retry and confirm once via Cashfree Sandbox when ${confirmationPath}`, async (t) => {
    process.env.ONLINE_PAYMENTS_ENABLED = "true";
    process.env.CASHFREE_KEY_ID = "isolated-key";
    process.env.CASHFREE_KEY_SECRET = "isolated-webhook-secret";
    process.env.CASHFREE_ENV = "sandbox";

    const order = {
      id: 11,
      user_id: 2,
      order_number: "TDB-test",
      payment_mode: "test",
      order_status: "Awaiting payment",
      payment_status: "Pending",
      cashfree_order_id: "TDB_11_cf",
      payment_session_id: "sess_11",
      total_amount: "600",
    };
    const cfPayment = {
      cf_payment_id: "cf_pay_123",
      order_id: "TDB_11_cf",
      payment_currency: "INR",
      payment_amount: 600,
      payment_group: "upi",
      payment_status: "SUCCESS",
    };

    let deductions = 0;
    let remainingStock = 1;
    let gatewayPaymentState = "FAILED";
    const rows = (r) => ({ rows: r });

    const client = {
      release() {},
      async query(sql, args) {
        if (sql.startsWith("SELECT * FROM orders")) return rows([{ ...order }]);
        if (sql.includes("FROM order_items WHERE order_id")) {
          return rows([{ variantId: 3, variant_id: 3, quantity: 1 }]);
        }
        if (sql.includes("SELECT stock")) return rows([{ stock: remainingStock }]);
        if (sql.includes("SUM(i.quantity)")) return rows([{ units: 0 }]);
        if (sql.includes("SELECT active")) return rows([{ active: true }]);
        if (sql.includes("UPDATE product_variants")) deductions++;
        if (sql.includes("SET order_status = $1")) {
          Object.assign(order, {
            order_status: args[0],
            payment_status: "Paid",
            cashfree_payment_id: args[1],
            payment_method: args[3],
          });
        }
        return rows([]);
      },
    };
    t.mock.method(pool, "connect", async () => client);
    t.mock.method(pool, "query", async (sql) => {
      if (sql.includes("FROM orders")) return rows([{ ...order }]);
      if (sql.includes("SET payment_status = 'Failed'") && order.payment_status !== "Paid") {
        order.payment_status = "Failed";
      }
      return rows([]);
    });

    t.mock.method(globalThis, "fetch", async (url) => {
      if (String(url).endsWith("/payments")) {
        return mockJsonResponse(
          gatewayPaymentState === "SUCCESS"
            ? [cfPayment]
            : [{ cf_payment_id: "cf_fail_1", payment_status: "FAILED", payment_amount: 600, payment_currency: "INR" }]
        );
      }
      return mockJsonResponse({
        order_id: order.cashfree_order_id,
        order_status: gatewayPaymentState === "SUCCESS" ? "PAID" : "ACTIVE",
        payment_session_id: order.payment_session_id,
      });
    });

    function response() {
      return {
        status(code) {
          this.code = code;
          return this;
        },
        json(data) {
          this.data = data;
        },
        sendStatus(code) {
          this.code = code;
        },
      };
    }

    async function notify(eventType, secret = process.env.CASHFREE_KEY_SECRET, amount = 600) {
      const timestamp = "1700000000000";
      const status = eventType === "PAYMENT_SUCCESS_WEBHOOK" ? "SUCCESS" : "FAILED";
      const body = Buffer.from(
        JSON.stringify({
          type: eventType,
          data: {
            order: { order_id: order.cashfree_order_id },
            payment: {
              ...cfPayment,
              cf_payment_id: status === "FAILED" ? "cf_fail_1" : cfPayment.cf_payment_id,
              payment_status: status,
              payment_amount: amount,
            },
          },
        })
      );
      const signature = createHmac("sha256", secret || "none")
        .update(timestamp + body.toString("utf8"))
        .digest("base64");
      const res = response();
      await receiveCashfreeWebhook(
        {
          body,
          get: (h) =>
            h.toLowerCase() === "x-webhook-signature"
              ? signature
              : h.toLowerCase() === "x-webhook-timestamp"
              ? timestamp
              : undefined,
        },
        res
      );
      return res.code;
    }

    assert.equal(await notify("PAYMENT_SUCCESS_WEBHOOK", "wrong-secret"), 401);
    assert.equal(await notify("PAYMENT_SUCCESS_WEBHOOK", undefined, 10), 409);
    assert.equal(deductions, 0);

    assert.equal(await notify("PAYMENT_FAILED_WEBHOOK"), 204);
    assert.equal(order.payment_status, "Failed");

    const retry = response();
    await retrySavedPayment({ params: { id: 11 }, user: { id: 2 }, get: () => "http://localhost:5173" }, retry);
    assert.equal(retry.data.orderId, order.cashfree_order_id);
    assert.equal(retry.data.paymentSessionId, order.payment_session_id);

    gatewayPaymentState = "SUCCESS";
    if (confirmationPath === "customer returns") {
      const confirmation = response();
      await verifyPaymentAndCreateOrder(
        { user: { id: 2 }, body: { orderId: order.cashfree_order_id } },
        confirmation
      );
      assert.equal(confirmation.code, 201);
      assert.equal(confirmation.data.order.paymentStatus, "Paid");
      assert.equal(confirmation.data.order.total, "600");
    }

    assert.equal(await notify("PAYMENT_SUCCESS_WEBHOOK"), 204);
    assert.equal(await notify("PAYMENT_SUCCESS_WEBHOOK"), 204);
    assert.equal(await notify("PAYMENT_FAILED_WEBHOOK"), 204);
    assert.equal(order.payment_status, "Paid");
    assert.equal(order.payment_method, "Online (Cashfree) - UPI");
    assert.equal(order.order_status, "Confirmed");
    assert.equal(deductions, 1);

    // If hold expired & stock is 0 when payment succeeds, mark Stock review without deducting
    Object.assign(order, {
      order_status: "Awaiting payment",
      payment_status: "Pending",
      cashfree_payment_id: null,
    });
    remainingStock = 0;
    deductions = 0;
    assert.equal(await notify("PAYMENT_SUCCESS_WEBHOOK"), 204);
    assert.equal(await notify("PAYMENT_SUCCESS_WEBHOOK"), 204);
    assert.equal(order.order_status, "Stock review");
    assert.equal(order.payment_status, "Paid");
    assert.equal(deductions, 0);
  });
}

test("admin reconciliation checks sandbox mode and records Cashfree refund without restocking", async (t) => {
  process.env.CASHFREE_KEY_ID = "test-client-id";
  process.env.CASHFREE_KEY_SECRET = "test-secret";
  process.env.CASHFREE_ENV = "sandbox";

  const order = {
    id: 7,
    user_id: 2,
    payment_mode: "live",
    cashfree_order_id: "TDB_7_refund",
    total_amount: "600",
  };
  const writes = [];
  t.mock.method(pool, "query", async (sql, args) => {
    if (sql.startsWith("SELECT")) return { rows: [{ ...order }] };
    writes.push({ sql, args });
    return { rows: [] };
  });

  let lookups = 0;
  t.mock.method(globalThis, "fetch", async (url) => {
    lookups++;
    if (String(url).endsWith("/payments")) {
      return mockJsonResponse([
        {
          cf_payment_id: "cf_pay_refund",
          order_id: "TDB_7_refund",
          payment_currency: "INR",
          payment_amount: 600,
          payment_status: "SUCCESS",
        },
      ]);
    }
    if (String(url).endsWith("/refunds")) {
      return mockJsonResponse([
        { refund_id: "cf_ref_1", refund_amount: 600, refund_status: "SUCCESS" },
      ]);
    }
    return mockJsonResponse({ order_id: "TDB_7_refund", order_status: "PAID" });
  });

  const res = {
    code: 200,
    status(code) {
      this.code = code;
      return this;
    },
    json(data) {
      this.data = data;
    },
  };

  await checkAdminPayment({ params: { id: 7 } }, res);
  assert.equal(res.code, 409);
  assert.equal(lookups, 0);

  order.payment_mode = "test";
  await checkAdminPayment({ params: { id: 7 } }, res);
  assert.equal(lookups, 3);
  const refund = writes.find((write) => write.sql.includes("refunded_amount"));
  assert.deepEqual(refund.args, ["Refunded", 600, "cf_pay_refund", 7]);
  assert.equal(writes.some((write) => write.sql.includes("product_variants")), false);
  assert.match(res.data.message, /Refund status updated/);
});
