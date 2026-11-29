import crypto from "node:crypto";

const CASHFREE_SANDBOX_BASE_URL = "https://sandbox.cashfree.com/pg";
const DEFAULT_CASHFREE_API_VERSION = "2023-08-01";
const REQUEST_TIMEOUT_MS = 10000;

/**
 * Resolve and validate Cashfree Sandbox configuration from backend environment variables.
 * Supports both CASHFREE_KEY_ID/CASHFREE_KEY_SECRET and CASHFREE_CLIENT_ID/CASHFREE_CLIENT_SECRET.
 * Strictly enforces Sandbox mode and refuses any non-sandbox environment.
 */
export function getCashfreeConfig() {
  const clientId = (
    process.env.CASHFREE_KEY_ID ||
    process.env.CASHFREE_CLIENT_ID ||
    ""
  ).trim();
  const clientSecret = (
    process.env.CASHFREE_KEY_SECRET ||
    process.env.CASHFREE_CLIENT_SECRET ||
    ""
  ).trim();
  const environment = (
    process.env.CASHFREE_ENV ||
    process.env.CASHFREE_ENVIRONMENT ||
    "sandbox"
  )
    .trim()
    .toLowerCase();
  const apiVersion = (
    process.env.CASHFREE_API_VERSION || DEFAULT_CASHFREE_API_VERSION
  ).trim();

  if (environment !== "sandbox") {
    throw new Error(
      `Cashfree environment must be 'sandbox' for this integration (received '${environment}'). Production is blocked.`
    );
  }

  if (!clientId || !clientSecret) {
    throw new Error(
      "Cashfree Sandbox credentials are missing. Configure CASHFREE_KEY_ID and CASHFREE_KEY_SECRET in backend .env."
    );
  }

  return {
    clientId,
    clientSecret,
    environment: "sandbox",
    apiVersion,
    baseUrl: CASHFREE_SANDBOX_BASE_URL,
  };
}

export function isCashfreeSandboxConfigured() {
  try {
    getCashfreeConfig();
    return true;
  } catch {
    return false;
  }
}

async function cashfreeRequest(path, { method = "GET", body } = {}) {
  const config = getCashfreeConfig();
  const url = `${config.baseUrl}${path}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "x-client-id": config.clientId,
        "x-client-secret": config.clientSecret,
        "x-api-version": config.apiVersion,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { message: text };
    }

    if (!response.ok) {
      const errMsg =
        data?.message ||
        data?.error_description ||
        `Cashfree API error (${response.status})`;
      const err = new Error(errMsg);
      err.status = response.status;
      err.cashfreeCode = data?.code;
      err.cashfreeType = data?.type;
      throw err;
    }

    return data;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Create a Cashfree order in Sandbox mode and return order_id + payment_session_id.
 */
export async function createCashfreeOrder({
  orderId,
  amount,
  currency = "INR",
  customerDetails,
  returnUrl,
  notifyUrl,
  orderNote,
}) {
  const numericAmount = Number(Number(amount).toFixed(2));
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    throw new Error("Invalid Cashfree order amount.");
  }

  const payload = {
    order_id: orderId,
    order_amount: numericAmount,
    order_currency: currency,
    customer_details: {
      customer_id: String(customerDetails.customerId),
      customer_name: String(customerDetails.customerName || "Customer").slice(0, 100),
      customer_email: String(customerDetails.customerEmail || ""),
      customer_phone: String(customerDetails.customerPhone || ""),
    },
    order_meta: {
      return_url: returnUrl,
      ...(notifyUrl ? { notify_url: notifyUrl } : {}),
    },
    ...(orderNote ? { order_note: String(orderNote).slice(0, 250) } : {}),
  };

  return cashfreeRequest("/orders", { method: "POST", body: payload });
}

/**
 * Fetch an order's authoritative state from Cashfree Sandbox.
 */
export async function fetchCashfreeOrder(cashfreeOrderId) {
  if (!cashfreeOrderId) throw new Error("Cashfree order ID is required.");
  return cashfreeRequest(`/orders/${encodeURIComponent(cashfreeOrderId)}`, {
    method: "GET",
  });
}

/**
 * Fetch all payment attempts for a Cashfree order from Sandbox.
 */
export async function fetchCashfreePayments(cashfreeOrderId) {
  if (!cashfreeOrderId) throw new Error("Cashfree order ID is required.");
  const data = await cashfreeRequest(
    `/orders/${encodeURIComponent(cashfreeOrderId)}/payments`,
    { method: "GET" }
  );
  return Array.isArray(data) ? data : [];
}

/**
 * Fetch refunds for a Cashfree order from Sandbox.
 */
export async function fetchCashfreeRefunds(cashfreeOrderId) {
  if (!cashfreeOrderId) throw new Error("Cashfree order ID is required.");
  const data = await cashfreeRequest(
    `/orders/${encodeURIComponent(cashfreeOrderId)}/refunds`,
    { method: "GET" }
  );
  return Array.isArray(data) ? data : [];
}

/**
 * Verify Cashfree webhook HMAC-SHA256 signature.
 * Cashfree computes: base64(hmac_sha256(timestamp + rawBody, clientSecret))
 */
export function verifyCashfreeWebhookSignature({
  rawBody,
  timestamp,
  signature,
}) {
  if (!timestamp || typeof signature !== "string" || !signature.trim()) {
    return false;
  }

  const secret = (
    process.env.CASHFREE_WEBHOOK_SECRET ||
    process.env.CASHFREE_KEY_SECRET ||
    process.env.CASHFREE_CLIENT_SECRET ||
    ""
  ).trim();

  if (!secret) return false;

  const rawText = Buffer.isBuffer(rawBody)
    ? rawBody.toString("utf8")
    : String(rawBody || "");
  const signedPayload = `${String(timestamp)}${rawText}`;

  const expected = crypto
    .createHmac("sha256", secret)
    .update(signedPayload, "utf8")
    .digest("base64");

  const expectedBuf = Buffer.from(expected, "utf8");
  const suppliedBuf = Buffer.from(signature.trim(), "utf8");
  if (expectedBuf.length !== suppliedBuf.length) return false;

  return crypto.timingSafeEqual(expectedBuf, suppliedBuf);
}

/**
 * Extract a clean, non-sensitive payment method category label for storage/UI.
 */
export function formatCashfreePaymentMethod(payment) {
  const group = String(payment?.payment_group || "").toLowerCase();
  const methodObj = payment?.payment_method || {};
  let label = "";

  if (group === "upi" || methodObj.upi) label = "UPI";
  else if (group === "credit_card" || group === "debit_card" || methodObj.card)
    label = "Card";
  else if (group === "net_banking" || methodObj.netbanking) label = "Netbanking";
  else if (group === "app" || methodObj.app) label = "Wallet";
  else if (group === "emi" || methodObj.emi) label = "EMI";
  else if (group === "pay_later" || methodObj.paylater) label = "Pay later";

  return label ? `Online (Cashfree) - ${label}` : "Online (Cashfree)";
}
