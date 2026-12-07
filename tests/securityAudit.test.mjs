import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import pool from "../server/config/db.js";
import app from "../server/app.js";

test("security headers, auth/admin guards, IDOR protection, upload validation, and webhook verification", async (t) => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || "test_jwt_secret_for_security_audit_only";
  process.env.CASHFREE_ENV = "sandbox";
  process.env.CASHFREE_KEY_ID = "TEST_ID";
  process.env.CASHFREE_KEY_SECRET = "cfsk_ma_test_secret";
  process.env.CASHFREE_WEBHOOK_SECRET = "test_webhook_secret_123";

  // Allow store availability check without hitting live DB
  app.locals.ensureSchemaAvailable = async () => {};

  const customerAToken = jwt.sign({ id: 101 }, process.env.JWT_SECRET, { expiresIn: "1h" });
  const adminToken = jwt.sign({ id: 1 }, process.env.JWT_SECRET, { expiresIn: "1h" });

  t.mock.method(pool, "query", async (sql, params = []) => {
    const q = String(sql);

    if (q.includes("FROM users WHERE id = $1")) {
      const uid = Number(params[0]);
      if (uid === 101) {
        return {
          rows: [{ id: 101, full_name: "Customer A", email: "cust-a@example.invalid", is_admin: false }],
        };
      }
      if (uid === 1) {
        return {
          rows: [{ id: 1, full_name: "Admin User", email: "admin@example.invalid", is_admin: true }],
        };
      }
      return { rows: [] };
    }

    if (q.includes("FROM orders o") && q.includes("WHERE o.id = $1")) {
      // Order #55 belongs to Customer B (user_id: 202)
      if (String(params[0]) === "55") {
        return {
          rows: [{ id: 55, user_id: 202, order_number: "TDB-55", items: [] }],
        };
      }
      return { rows: [] };
    }

    return { rows: [] };
  });

  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    await t.test("global HTTP security headers are present and X-Powered-By is removed", async () => {
      const res = await fetch(`${baseUrl}/`);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("x-frame-options"), "DENY");
      assert.equal(res.headers.get("x-content-type-options"), "nosniff");
      assert.equal(res.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
      assert.ok(res.headers.get("permissions-policy"));
      assert.equal(res.headers.get("x-powered-by"), null);
    });

    await t.test("unauthenticated and non-admin requests to /api/admin/* are rejected", async () => {
      const unauth = await fetch(`${baseUrl}/api/admin/orders`);
      assert.equal(unauth.status, 401);

      const badToken = await fetch(`${baseUrl}/api/admin/orders`, {
        headers: { Authorization: "Bearer invalid.jwt.token" },
      });
      assert.equal(badToken.status, 401);

      const nonAdmin = await fetch(`${baseUrl}/api/admin/orders`, {
        headers: { Authorization: `Bearer ${customerAToken}` },
      });
      assert.equal(nonAdmin.status, 403);
    });

    await t.test("Customer A cannot access Customer B order (IDOR) and malformed IDs return 404", async () => {
      const idor = await fetch(`${baseUrl}/api/orders/55`, {
        headers: { Authorization: `Bearer ${customerAToken}` },
      });
      assert.equal(idor.status, 403);

      const malformed = await fetch(`${baseUrl}/api/orders/not-an-id`, {
        headers: { Authorization: `Bearer ${customerAToken}` },
      });
      assert.equal(malformed.status, 404);
    });

    await t.test("stock notification rejects malformed IDs with 400", async () => {
      const res = await fetch(`${baseUrl}/api/products/notify-restock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: "abc", contactInfo: "test@example.com" }),
      });
      assert.equal(res.status, 400);
    });

    await t.test("admin image upload blocks SVG data URIs and javascript: URLs", async () => {
      const svgUpload = await fetch(`${baseUrl}/api/admin/upload-image`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          image: "data:image/svg+xml;base64,PHN2Zz48c2NyaXB0PmFsZXJ0KDEpPC9zY3JpcHQ+PC9zdmc+",
        }),
      });
      assert.equal(svgUpload.status, 400);

      const jsUrl = await fetch(`${baseUrl}/api/admin/upload-image`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ image: "javascript:alert(1)" }),
      });
      assert.equal(jsUrl.status, 400);
    });

    await t.test("Cashfree webhook rejects missing or tampered signatures", async () => {
      const res = await fetch(`${baseUrl}/api/orders/cashfree-webhook`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-webhook-timestamp": String(Math.floor(Date.now() / 1000)),
          "x-webhook-signature": "tampered_signature",
        },
        body: JSON.stringify({ type: "PAYMENT_SUCCESS_WEBHOOK", data: {} }),
      });
      assert.ok(res.status === 401 || res.status === 403);
    });
  } finally {
    server.close();
  }
});
