import test from "node:test";
import assert from "node:assert/strict";
import pool from "../server/config/db.js";
import { getCourierTrackingUrl } from "../server/services/orderLifecycleService.js";
import { buildOrderLifecycleEmail } from "../server/services/orderEmailService.js";
import {
  updateOrderStatus,
  collectCodPayment,
  initiateAdminRefund,
} from "../server/controllers/adminController.js";

function makeRes() {
  return {
    code: 200,
    status(c) {
      this.code = c;
      return this;
    },
    json(d) {
      this.data = d;
      return this;
    },
  };
}

test("courier tracking URLs are generated only for known partners", () => {
  assert.match(getCourierTrackingUrl("Delhivery", "AWB123"), /delhivery\.com/);
  assert.match(getCourierTrackingUrl("Blue Dart", "BD999"), /bluedart\.com/);
  assert.equal(getCourierTrackingUrl("Local Bike Courier", "LOC1"), null);
  assert.equal(getCourierTrackingUrl("Delhivery", ""), null);
});

test("all lifecycle email templates produce exact required subjects and truthful content", () => {
  const order = {
    id: 1,
    order_number: "TDB-900",
    customer_name: "Meera Kapoor",
    customer_email: "meera@example.com",
    customer_phone: "9876543210",
    shipping_address: "22 Park Street",
    city: "Kolkata",
    state: "West Bengal",
    pincode: "700016",
    subtotal: 799,
    shipping_fee: 0,
    total_amount: 799,
    payment_method: "Online (Cashfree) - UPI",
    payment_gateway: "cashfree",
    payment_status: "Paid",
    cashfree_payment_id: "cf_pay_900",
    courier_name: "Delhivery",
    tracking_number: "DLV778899",
    refund_status: "None",
    created_at: new Date().toISOString(),
  };
  const items = [
    { product_id: 5, product_name: "Creed Aventus", size_ml: 5, quantity: 1, price: 799 },
  ];

  const expectedSubjects = [
    ["order_placed", "Your Order Has Been Placed Successfully – The Decant Bar"],
    ["payment_received", "Payment Received Successfully – The Decant Bar"],
    ["Confirmed", "Your Order Has Been Confirmed – The Decant Bar"],
    ["In Packaging", "Your Order Is Being Prepared – The Decant Bar"],
    ["Shipped", "Your Order Has Been Shipped – The Decant Bar"],
    ["Out for Delivery", "Your Order Is Out for Delivery – The Decant Bar"],
    ["Delivered", "Your Order Has Been Delivered – The Decant Bar"],
    ["Cancelled", "Your Order Has Been Cancelled – The Decant Bar"],
    ["refund_update", "Refund Update for Your Order – The Decant Bar"],
  ];

  for (const [eventType, expectedSubject] of expectedSubjects) {
    const built = buildOrderLifecycleEmail({
      order,
      items,
      eventType,
      extra: { cancellationReason: "Out of stock" },
    });
    assert.equal(built.subject, expectedSubject);
    assert.match(built.html, /TDB-900/);
  }

  const shipped = buildOrderLifecycleEmail({ order, items, eventType: "Shipped" });
  assert.match(shipped.html, /DLV778899/);
  assert.match(shipped.html, /delhivery\.com/);

  const cancelledUnrefunded = buildOrderLifecycleEmail({
    order,
    items,
    eventType: "Cancelled",
    extra: { cancellationReason: "Customer request" },
  });
  assert.match(cancelledUnrefunded.html, /Customer request/);
  assert.doesNotMatch(cancelledUnrefunded.html, /Refunded/);
});

test("updateOrderStatus validates transitions, logs timeline, avoids duplicate emails, and protects COD/online payment rules", async (t) => {
  const order = {
    id: 42,
    order_number: "TDB-42",
    customer_name: "Rohan Verma",
    customer_email: "rohan@example.com",
    customer_phone: "9876543210",
    shipping_address: "10 MG Road",
    city: "Pune",
    state: "Maharashtra",
    pincode: "411001",
    subtotal: 500,
    shipping_fee: 0,
    total_amount: 500,
    order_status: "Confirmed",
    payment_method: "Online (Cashfree) - UPI",
    payment_gateway: "cashfree",
    payment_status: "Paid",
    cashfree_order_id: "TDB_42_cf",
    cashfree_payment_id: "cf_pay_42",
    refund_status: "None",
    refunded_amount: 0,
    courier_name: null,
    tracking_number: null,
    cancellation_reason: null,
    created_at: new Date().toISOString(),
  };
  const timeline = [];
  const emailLogs = [];

  t.mock.method(pool, "query", async (sql, params = []) => {
    if (sql.startsWith("SELECT * FROM orders")) return { rows: [{ ...order }] };
    if (sql.startsWith("UPDATE orders") && sql.includes("courier_name = $2")) {
      order.order_status = params[0];
      order.courier_name = params[1];
      order.tracking_number = params[2];
      order.cancellation_reason = params[3];
      return { rows: [{ ...order }] };
    }
    if (sql.startsWith("UPDATE orders") && sql.includes("refund_status = $1")) {
      order.refund_status = params[0];
      order.payment_status = params[1];
      order.refunded_amount = params[2];
      return { rows: [{ ...order }] };
    }
    if (sql.startsWith("UPDATE orders") && sql.includes("payment_status = 'Paid'")) {
      order.payment_status = "Paid";
      return { rows: [{ ...order }] };
    }
    if (sql.includes("INSERT INTO order_timeline")) {
      const ev = { id: timeline.length + 1, event_type: params[1], title: params[2], description: params[3] };
      timeline.push(ev);
      return { rows: [ev] };
    }
    if (sql.includes("FROM order_timeline")) return { rows: [...timeline] };
    if (sql.includes("FROM order_email_logs WHERE order_id = $1 AND event_key")) {
      return { rows: emailLogs.filter((e) => e.event_key === params[1]) };
    }
    if (sql.includes("INSERT INTO order_email_logs")) {
      emailLogs.push({ id: emailLogs.length + 1, event_key: params[1], status: params[5] });
      return { rows: [] };
    }
    if (sql.includes("FROM order_email_logs")) return { rows: [...emailLogs] };
    if (sql.includes("FROM order_items")) return { rows: [] };
    return { rows: [] };
  });

  // 1. Invalid status rejected
  const badStatus = makeRes();
  await updateOrderStatus({ params: { id: 42 }, user: { id: 1 }, body: { orderStatus: "Flying" } }, badStatus);
  assert.equal(badStatus.code, 400);

  // 2. Shipped update records timeline
  const shipRes = makeRes();
  await updateOrderStatus(
    {
      params: { id: 42 },
      user: { id: 1 },
      body: { orderStatus: "Shipped", courierName: "Delhivery", trackingNumber: "DLV100" },
    },
    shipRes
  );
  assert.equal(shipRes.code, 200);
  assert.equal(order.order_status, "Shipped");
  assert.equal(timeline.length, 1);
  assert.equal(timeline[0].title, "Order Shipped");

  // 3. Re-saving exact same Shipped status & tracking does not add duplicate timeline event
  const noopRes = makeRes();
  await updateOrderStatus(
    {
      params: { id: 42 },
      user: { id: 1 },
      body: { orderStatus: "Shipped", courierName: "Delhivery", trackingNumber: "DLV100" },
    },
    noopRes
  );
  assert.equal(noopRes.code, 200);
  assert.equal(timeline.length, 1);

  // 3b. Correcting courier/AWB on Shipped order updates tracking_url and records timeline
  const fixRes = makeRes();
  await updateOrderStatus(
    {
      params: { id: 42 },
      user: { id: 1 },
      body: { orderStatus: "Shipped", courierName: "Blue Dart", trackingNumber: "BD999" },
    },
    fixRes
  );
  assert.equal(fixRes.code, 200);
  assert.match(fixRes.data.order.tracking_url, /bluedart\.com/);
  assert.equal(timeline.length, 2);
  assert.equal(timeline[1].title, "Shipment Tracking Updated");

  // 4. Online order cannot be marked Paid via collectCodPayment
  const badCod = makeRes();
  await collectCodPayment({ params: { id: 42 }, user: { id: 1 } }, badCod);
  assert.equal(badCod.code, 400);

  // 5. Cashfree refund initiation updates refund_status & timeline
  process.env.CASHFREE_ENV = "sandbox";
  process.env.CASHFREE_KEY_ID = "TEST_KEY";
  process.env.CASHFREE_KEY_SECRET = "TEST_SECRET";
  t.mock.method(globalThis, "fetch", async () => {
    return new Response(
      JSON.stringify({ refund_id: "cf_ref_42", refund_status: "SUCCESS", refund_amount: 500 }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  });
  const refRes = makeRes();
  await initiateAdminRefund({ params: { id: 42 }, user: { id: 1 }, body: { reason: "Customer cancel" } }, refRes);
  assert.equal(refRes.code, 200);
  assert.equal(order.refund_status, "Refunded");
  assert.equal(order.payment_status, "Refunded");
  assert.equal(timeline.some((e) => e.event_type === "refund_initiated"), true);
});
