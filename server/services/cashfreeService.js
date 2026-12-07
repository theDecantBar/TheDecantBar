import crypto from "node:crypto";

const CASHFREE_ENDPOINTS = {
  sandbox: "https://sandbox.cashfree.com/pg",
  production: "https://api.cashfree.com/pg",
};
const DEFAULT_CASHFREE_API_VERSION = "2023-08-01";
const REQUEST_TIMEOUT_MS = 10000;

function isProductionDeployment() {
  return (
    process.env.VERCEL_ENV === "production" ||
    (process.env.NODE_ENV === "production" && process.env.VERCEL_ENV !== "preview")
  );
}

function resolveCredentialsForEnvironment(environment) {
  if (environment === "production") {
    const clientId = (
      process.env.CASHFREE_PROD_KEY_ID ||
      process.env.CASHFREE_PROD_CLIENT_ID ||
      process.env.CASHFREE_KEY_ID ||
      process.env.CASHFREE_CLIENT_ID ||
      ""
    ).trim();
    const clientSecret = (
      process.env.CASHFREE_PROD_KEY_SECRET ||
      process.env.CASHFREE_PROD_CLIENT_SECRET ||
      process.env.CASHFREE_KEY_SECRET ||
      process.env.CASHFREE_CLIENT_SECRET ||
      ""
    ).trim();
    const webhookSecret = (
      process.env.CASHFREE_PROD_WEBHOOK_SECRET ||
      process.env.CASHFREE_WEBHOOK_SECRET ||
      clientSecret
    ).trim();

    if (/^(TEST|SANDBOX)_/i.test(clientId) || /^(TEST|SANDBOX)_/i.test(clientSecret)) {
      throw new Error(
        "Sandbox credentials cannot be used when CASHFREE_ENV is set to 'production'."
      );
    }

    return { clientId, clientSecret, webhookSecret };
  }

  const clientId = (
    process.env.CASHFREE_SANDBOX_KEY_ID ||
    process.env.CASHFREE_SANDBOX_CLIENT_ID ||
    process.env.CASHFREE_KEY_ID ||
    process.env.CASHFREE_CLIENT_ID ||
    ""
  ).trim();
  const clientSecret = (
    process.env.CASHFREE_SANDBOX_KEY_SECRET ||
    process.env.CASHFREE_SANDBOX_CLIENT_SECRET ||
    process.env.CASHFREE_KEY_SECRET ||
    process.env.CASHFREE_CLIENT_SECRET ||
    ""
  ).trim();
  const webhookSecret = (
    process.env.CASHFREE_SANDBOX_WEBHOOK_SECRET ||
    process.env.CASHFREE_WEBHOOK_SECRET ||
    clientSecret
  ).trim();

  if (/^PROD_/i.test(clientId) || /^PROD_/i.test(clientSecret)) {
    throw new Error(
      "Production credentials cannot be used when CASHFREE_ENV is set to 'sandbox'."
    );
  }

  return { clientId, clientSecret, webhookSecret };
}

/**
 * Resolve and validate Cashfree configuration for Sandbox or Production.
 * Rejects invalid environments and prevents silent fallback to Sandbox in production deployments.
 */
export function getCashfreeConfig() {
  const rawEnv = (
    process.env.CASHFREE_ENV ||
    process.env.CASHFREE_ENVIRONMENT ||
    ""
  )
    .trim()
    .toLowerCase();

  if (!rawEnv && isProductionDeployment()) {
    throw new Error(
      "CASHFREE_ENV must be explicitly set to 'production' in production deployments."
    );
  }

  const environment = rawEnv || "sandbox";

  if (!Object.prototype.hasOwnProperty.call(CASHFREE_ENDPOINTS, environment)) {
    throw new Error(
      `Invalid CASHFREE_ENV '${environment}'. Allowed values are 'sandbox' or 'production'.`
    );
  }

  const { clientId, clientSecret, webhookSecret } =
    resolveCredentialsForEnvironment(environment);

  if (!clientId || !clientSecret) {
    throw new Error(
      `Cashfree ${environment} credentials are missing. Configure CASHFREE_KEY_ID and CASHFREE_KEY_SECRET (or environment-specific variables) in backend .env.`
    );
  }

  const apiVersion = (
    process.env.CASHFREE_API_VERSION || DEFAULT_CASHFREE_API_VERSION
  ).trim();

  return {
    clientId,
    clientSecret,
    webhookSecret,
    environment,
    paymentMode: environment === "production" ? "live" : "test",
    apiVersion,
    baseUrl: CASHFREE_ENDPOINTS[environment],
  };
}

export function isCashfreeConfigured() {
  try {
    getCashfreeConfig();
    return true;
  } catch {
    return false;
  }
}

export function validateCashfreeUrls({ returnUrl, notifyUrl, environment }) {
  if (environment !== "production") return;

  const checkHttps = (urlStr, label) => {
    let parsed;
    try {
      parsed = new URL(urlStr);
    } catch {
      throw new Error(`Invalid ${label} for Cashfree production.`);
    }
    if (parsed.protocol !== "https:") {
      throw new Error(`${label} must use HTTPS in Cashfree production mode.`);
    }
    if (["localhost", "127.0.0.1", "0.0.0.0"].includes(parsed.hostname)) {
      throw new Error(`${label} cannot point to localhost in Cashfree production mode.`);
    }
  };

  if (!returnUrl) {
    throw new Error("FRONTEND_URL / return_url is required in Cashfree production mode.");
  }
  checkHttps(returnUrl, "return_url");

  if (notifyUrl) {
    checkHttps(notifyUrl, "CASHFREE_NOTIFY_URL");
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
 * Create a Cashfree order in the configured environment and return order_id + payment_session_id.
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
  const config = getCashfreeConfig();
  validateCashfreeUrls({ returnUrl, notifyUrl, environment: config.environment });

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
 * Fetch an order's authoritative state from Cashfree.
 */
export async function fetchCashfreeOrder(cashfreeOrderId) {
  if (!cashfreeOrderId) throw new Error("Cashfree order ID is required.");
  return cashfreeRequest(`/orders/${encodeURIComponent(cashfreeOrderId)}`, {
    method: "GET",
  });
}

/**
 * Fetch all payment attempts for a Cashfree order.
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
 * Fetch refunds for a Cashfree order.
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
 * Initiate a refund for a Cashfree order in the active environment.
 */
export async function createCashfreeRefund({
  cashfreeOrderId,
  refundAmount,
  refundId,
  refundNote = "Order refund from The Decant Bar",
}) {
  if (!cashfreeOrderId) throw new Error("Cashfree order ID is required.");
  const numericAmount = Number(Number(refundAmount).toFixed(2));
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    throw new Error("Invalid refund amount.");
  }
  const safeRefundId =
    refundId || `ref_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;

  return cashfreeRequest(
    `/orders/${encodeURIComponent(cashfreeOrderId)}/refunds`,
    {
      method: "POST",
      body: {
        refund_amount: numericAmount,
        refund_id: safeRefundId,
        refund_note: String(refundNote).slice(0, 250),
      },
    }
  );
}

/**
 * Verify Cashfree webhook HMAC-SHA256 signature.
 * Cashfree computes: base64(hmac_sha256(timestamp + rawBody, webhookSecret))
 */
export function verifyCashfreeWebhookSignature({
  rawBody,
  timestamp,
  signature,
}) {
  if (!timestamp || typeof signature !== "string" || !signature.trim()) {
    return false;
  }

  let secret;
  try {
    secret = getCashfreeConfig().webhookSecret;
  } catch {
    return false;
  }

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
