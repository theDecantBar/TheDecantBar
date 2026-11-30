import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyOrderPayment,
  generateOwnerOrderAlertHtml,
  generateCustomerOrderEmailHtml,
  generateCustomerOrderEmailText,
  sendOrderConfirmationEmail,
} from "../server/services/orderEmailService.js";
import pool from "../server/config/db.js";
import {
  INDIAN_STATES,
  getCitiesForState,
  normalizeIndianStateName,
} from "../src/data/indianLocations.js";
import { lookupIndianPincode } from "../src/services/pincodeLookup.js";

test("classifyOrderPayment & email templates handle Cashfree UPI, Card, failed, COD, and missing methods accurately", () => {
  const sampleItems = [
    { product_name: "Dior Sauvage", size_ml: 5, quantity: 1, price: 229 },
  ];
  const baseOrder = {
    order_number: "TDB-101",
    customer_name: "Aarav Sharma",
    customer_email: "aarav@example.com",
    customer_phone: "9876543210",
    shipping_address: "12 Mall Road",
    city: "Moga",
    state: "Punjab",
    pincode: "142001",
    subtotal: 229,
    shipping_fee: 0,
    total_amount: 229,
    created_at: new Date().toISOString(),
  };

  // 1. Cashfree UPI Paid -> MUST NOT be classified as COD despite "Cashfree" containing "cash"
  const cfUpi = {
    ...baseOrder,
    payment_method: "Online (Cashfree) - UPI",
    payment_gateway: "cashfree",
    payment_status: "Paid",
    cashfree_payment_id: "cf_pay_upi_1",
  };
  const upiClass = classifyOrderPayment(cfUpi);
  assert.equal(upiClass.kind, "paid_online");
  assert.equal(upiClass.isCod, false);
  assert.equal(upiClass.adminSubjectPrefix, "New Paid Order Received");
  const upiOwnerHtml = generateOwnerOrderAlertHtml({ order: cfUpi, items: sampleItems });
  assert.match(upiOwnerHtml, /New Online Payment Order Received/);
  assert.doesNotMatch(upiOwnerHtml, /New COD Order Received/);
  const upiCustHtml = generateCustomerOrderEmailHtml({ order: cfUpi, items: sampleItems });
  assert.doesNotMatch(upiCustHtml, /Due upon Delivery/);
  assert.match(upiCustHtml, /Online \(Cashfree\) - UPI/);

  // 2. Cashfree Card Paid
  const cfCard = {
    ...baseOrder,
    payment_method: "Online (Cashfree) - Card",
    payment_gateway: "cashfree",
    payment_status: "Paid",
    cashfree_payment_id: "cf_pay_card_2",
  };
  const cardClass = classifyOrderPayment(cfCard);
  assert.equal(cardClass.kind, "paid_online");
  assert.equal(cardClass.isCod, false);

  // 3. Initiated but Failed -> generic, NOT paid, NOT COD
  const failedOrder = {
    ...baseOrder,
    payment_method: "Online (Cashfree)",
    payment_gateway: "cashfree",
    payment_status: "Failed",
  };
  const failedClass = classifyOrderPayment(failedOrder);
  assert.equal(failedClass.kind, "generic");
  assert.equal(failedClass.isOnlinePaid, false);
  assert.equal(failedClass.isCod, false);

  // 4. Abandoned / Pending -> generic, NOT paid, NOT COD
  const pendingOrder = {
    ...baseOrder,
    payment_method: "Online (Cashfree)",
    payment_gateway: "cashfree",
    payment_status: "Pending",
  };
  const pendingClass = classifyOrderPayment(pendingOrder);
  assert.equal(pendingClass.kind, "generic");
  assert.equal(pendingClass.isCod, false);

  // 5. Explicit COD
  const codOrder = {
    ...baseOrder,
    payment_method: "COD",
    payment_status: "Pending",
  };
  const codClass = classifyOrderPayment(codOrder);
  assert.equal(codClass.kind, "cod");
  assert.equal(codClass.isCod, true);
  assert.equal(codClass.adminSubjectPrefix, "New COD Order Received");

  // 6. Missing payment method -> generic, NEVER COD
  const missingOrder = {
    ...baseOrder,
    payment_method: null,
    payment_status: "Pending",
  };
  const missingClass = classifyOrderPayment(missingOrder);
  assert.equal(missingClass.kind, "generic");
  assert.equal(missingClass.isCod, false);
  assert.equal(missingClass.adminSubjectPrefix, "New Order Received");
  const missingText = generateCustomerOrderEmailText({ order: missingOrder, items: sampleItems });
  assert.doesNotMatch(missingText, /Cash on Delivery/);
});

test("duplicate order email is skipped when confirmation_email_sent is already true", async (t) => {
  t.mock.method(pool, "query", async () => ({
    rows: [
      {
        id: 55,
        order_number: "TDB-DUP",
        order_status: "Confirmed",
        confirmation_email_sent: true,
        confirmation_email_sent_at: new Date().toISOString(),
      },
    ],
  }));

  const res = await sendOrderConfirmationEmail(55);
  assert.equal(res.success, true);
  assert.equal(res.alreadySent, true);
});

test("Indian states/cities dataset and PIN lookup (142001 -> Moga, Punjab) work with caching", async (t) => {
  assert.equal(INDIAN_STATES.length, 36);
  const pMatches = INDIAN_STATES.filter((s) => s.toLowerCase().startsWith("p"));
  assert.deepEqual(pMatches, ["Puducherry", "Punjab"]);
  assert.equal(normalizeIndianStateName("punjab"), "Punjab");
  assert.equal(normalizeIndianStateName("NCT of Delhi"), "Delhi");

  const punjabCities = getCitiesForState("Punjab");
  assert.ok(punjabCities.includes("Moga"));
  assert.ok(punjabCities.includes("Mohali"));
  assert.equal(punjabCities.includes("Mumbai"), false);

  let fetchCalls = 0;
  t.mock.method(globalThis, "fetch", async (url) => {
    fetchCalls++;
    assert.match(String(url), /api\.postalpincode\.in\/pincode\/142001$/);
    return new Response(
      JSON.stringify([
        {
          Status: "Success",
          PostOffice: [
            { Name: "Moga", District: "Moga", Block: "Moga", State: "Punjab" },
            { Name: "Moga Kacheri", District: "Moga", Block: "Moga", State: "Punjab" },
          ],
        },
      ]),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  });

  const loc1 = await lookupIndianPincode("142001");
  assert.equal(loc1.state, "Punjab");
  assert.equal(loc1.city, "Moga");
  assert.deepEqual(loc1.localities, ["Moga", "Moga Kacheri"]);

  // Second lookup for same PIN hits cache without calling fetch again
  const loc2 = await lookupIndianPincode("142001");
  assert.equal(loc2.city, "Moga");
  assert.equal(fetchCalls, 1);

  await assert.rejects(() => lookupIndianPincode("000000"), /valid 6-digit/i);
  assert.equal(fetchCalls, 1);
});
