import pool from "../config/db.js";
import { invalidateProductCache } from "./productController.js";
import {
  sendOrderConfirmationEmail,
  sendOrderLifecycleEmail,
} from "../services/orderEmailService.js";
import {
  recordOrderEvent,
  getCourierTrackingUrl,
} from "../services/orderLifecycleService.js";
import crypto from "node:crypto";
import { blockDisabledOnlinePayments } from "../config/paymentAvailability.js";
import { getOffersConfig } from "../services/offersService.js";
import {
  evaluatePromoCode,
  incrementPromoUsage,
  normalizePromoCode,
} from "../services/promoService.js";
import { formatVariantLabel, normalizeVariantType } from "../utils/variantUtils.js";
import { validateDiscoverySetCartItem } from "./discoverySetController.js";
import {
  availablePartialBottleStock,
  validatePartialBottleCartItem,
} from "../services/partialBottleService.js";
import {
  getCashfreeConfig,
  createCashfreeOrder as createCashfreeGatewayOrder,
  fetchCashfreeOrder,
  fetchCashfreePayments,
  fetchCashfreeRefunds,
  verifyCashfreeWebhookSignature,
  formatCashfreePaymentMethod,
} from "../services/cashfreeService.js";

function resolveFrontendBaseUrl(req) {
  const configured = (
    process.env.FRONTEND_URL ||
    process.env.CLIENT_URL ||
    ""
  ).trim();
  if (configured) return configured.replace(/\/+$/, "");
  const origin = req.get?.("origin");
  if (origin && /^https?:\/\//i.test(origin)) {
    return origin.replace(/\/+$/, "");
  }
  return "http://localhost:5173";
}

// Lock the variant before reading holds so competing checkouts serialize.
async function availableStock(client, variantId, excludedOrderId = null) {
  const { rows } = await client.query(
    "SELECT stock FROM product_variants WHERE id = $1 FOR UPDATE",
    [variantId]
  );
  if (!rows.length) return 0;
  if (rows[0].stock == null) return Infinity;
  const held = await client.query(
    `SELECT COALESCE(SUM(i.quantity), 0) AS units FROM order_items i
     JOIN orders o ON o.id = i.order_id
     WHERE i.variant_id = $1 AND o.order_status = 'Awaiting payment'
       AND o.payment_hold_until > clock_timestamp() AND o.id IS DISTINCT FROM $2`,
    [variantId, excludedOrderId]
  );
  return rows[0].stock - Number(held.rows[0].units);
}

/**
 * Server-side cart validation and price calculation helper.
 * Never trust unit prices or totals provided by the frontend.
 * Queries database records directly for each variant and product.
 */
async function validateAndCalculateCart(
  client,
  items,
  { promoCode = "", userId = null, customerEmail = null } = {}
) {
  if (!items || !Array.isArray(items) || items.length === 0) {
    throw new Error("Cart cannot be empty when creating an order.");
  }

  const validatedItems = [];
  let subtotal = 0;

  for (const item of items) {
    // Handle configurable Discovery Set line items (validated strictly server-side)
    if (item.itemType === "discovery_set" || item.discoverySetId) {
      const dsItem = await validateDiscoverySetCartItem(client, item);
      validatedItems.push(dsItem);
      continue;
    }

    // Handle Partial / Leftover Bottle line items (validated strictly server-side)
    if (item.itemType === "partial_bottle" || item.partialBottleId) {
      const pbItem = await validatePartialBottleCartItem(client, item);
      validatedItems.push(pbItem);
      continue;
    }

    const qty = Number(item.quantity);
    if (!Number.isSafeInteger(qty) || qty <= 0) {
      throw new Error(
        `Invalid quantity for item "${item.name || "Fragrance"}".`
      );
    }

    let variantRow = null;

    if (item.variantId) {
      const vRes = await client.query(
        `SELECT pv.id, pv.product_id, pv.size_ml, COALESCE(pv.variant_type, 'sample') AS variant_type, pv.price, pv.stock,
                p.name AS product_name, p.image_url
         FROM product_variants pv
         JOIN products p ON pv.product_id = p.id
         WHERE pv.id = $1 AND pv.active IS NOT FALSE AND COALESCE(p.is_archived, false) = false`,
        [item.variantId]
      );
      if (vRes.rows.length > 0) {
        variantRow = vRes.rows[0];
      }
    }

    if (!variantRow && (item.productId || item.id) && item.size_ml) {
      const vType = item.variant_type ? normalizeVariantType(item.variant_type) : null;
      const vRes = await client.query(
        vType
          ? `SELECT pv.id, pv.product_id, pv.size_ml, COALESCE(pv.variant_type, 'sample') AS variant_type, pv.price, pv.stock,
                    p.name AS product_name, p.image_url
             FROM product_variants pv
             JOIN products p ON pv.product_id = p.id
             WHERE pv.product_id = $1 AND pv.size_ml = $2 AND COALESCE(pv.variant_type, 'sample') = $3
               AND pv.active IS NOT FALSE AND COALESCE(p.is_archived, false) = false`
          : `SELECT pv.id, pv.product_id, pv.size_ml, COALESCE(pv.variant_type, 'sample') AS variant_type, pv.price, pv.stock,
                    p.name AS product_name, p.image_url
             FROM product_variants pv
             JOIN products p ON pv.product_id = p.id
             WHERE pv.product_id = $1 AND pv.size_ml = $2
               AND pv.active IS NOT FALSE AND COALESCE(p.is_archived, false) = false`,
        vType
          ? [item.productId || item.id, item.size_ml, vType]
          : [item.productId || item.id, item.size_ml]
      );
      if (vRes.rows.length > 0) {
        variantRow = vRes.rows[0];
      }
    }

    if (!variantRow) {
      throw new Error(
        `Fragrance variant not found for "${item.name || "Selected item"}" (${formatVariantLabel(item.size_ml || "", item.variant_type)}).`
      );
    }

    if (validatedItems.some((line) => line.variantId === variantRow.id)) {
      throw new Error("Please combine duplicate sizes in your cart.");
    }
    const unitPrice = Number(variantRow.price);
    if (
      !Number.isFinite(unitPrice) ||
      unitPrice <= 0 ||
      !Number.isSafeInteger(Math.round(unitPrice * 100) * qty)
    ) {
      throw new Error(
        "This product has an invalid price. Please contact support."
      );
    }
    const lineTotal = unitPrice * qty;
    subtotal += lineTotal;

    validatedItems.push({
      productId: variantRow.product_id,
      variantId: variantRow.id,
      name: variantRow.product_name,
      size_ml: variantRow.size_ml,
      variant_type: normalizeVariantType(variantRow.variant_type),
      price: unitPrice,
      quantity: qty,
      image_url: variantRow.image_url || item.image_url || null,
      lineTotal,
    });
  }

  // Every checkout locks shared variants in the same order to prevent deadlocks.
  subtotal = 0;
  const productLines = validatedItems.filter(
    (item) => item.itemType !== "discovery_set" && item.itemType !== "partial_bottle"
  );
  for (const item of [...productLines].sort(
    (a, b) => a.variantId - b.variantId
  )) {
    if ((await availableStock(client, item.variantId)) < item.quantity) {
      throw new Error(
        `Insufficient available stock for ${item.name} (${formatVariantLabel(item.size_ml, item.variant_type)}).`
      );
    }
    const current = await client.query(
      "SELECT price, active FROM product_variants WHERE id = $1",
      [item.variantId]
    );
    if (!current.rows[0] || current.rows[0].active === false) {
      throw new Error("This size is no longer available.");
    }
    const price = Number(current.rows[0].price);
    if (
      !Number.isFinite(price) ||
      price <= 0 ||
      !Number.isSafeInteger(Math.round(price * 100) * item.quantity)
    ) {
      throw new Error(
        "This product has an invalid price. Please contact support."
      );
    }
    item.price = price;
    item.lineTotal = (Math.round(price * 100) * item.quantity) / 100;
    subtotal += item.lineTotal;
  }
  for (const item of validatedItems) {
    if (item.itemType === "discovery_set" || item.itemType === "partial_bottle") {
      subtotal += item.lineTotal;
    }
  }

  const offers = await getOffersConfig({ client });
  const freeThreshold = Number(offers.freeShippingThreshold ?? 499);
  const stdFee = Number(offers.standardShippingFee ?? 80);
  const discActive = Boolean(offers.discountActive);
  const discPct = Number(offers.discountPercent ?? 0);
  const discMin = Number(offers.discountMinSubtotal ?? 999);

  const shippingFee =
    subtotal >= freeThreshold ? 0 : subtotal > 0 ? stdFee : 0;
  let autoDiscountAmount =
    discActive && discPct > 0 && subtotal >= discMin
      ? Math.round(subtotal * (discPct / 100))
      : 0;
  let promoDiscountAmount = 0;
  let appliedPromoCode = null;

  const cleanPromo = normalizePromoCode(promoCode);
  if (cleanPromo) {
    const promoResult = await evaluatePromoCode(client, {
      code: cleanPromo,
      subtotal,
      autoDiscount: autoDiscountAmount,
      userId,
      customerEmail,
      lockForUpdate: true,
    });
    autoDiscountAmount = promoResult.autoDiscount;
    promoDiscountAmount = promoResult.promoDiscount;
    appliedPromoCode = promoResult.code;
  }

  const discountAmount = autoDiscountAmount + promoDiscountAmount;
  const total = Math.max(0, subtotal - discountAmount + shippingFee);

  return {
    validatedItems,
    subtotal,
    autoDiscountAmount,
    promoDiscountAmount,
    promoCode: appliedPromoCode,
    discountAmount,
    shippingFee,
    total,
  };
}

/**
 * Server-side validation for customer contact and shipping details.
 */
export function validateCustomerAndShippingDetails({
  fullName,
  email,
  phone,
  address,
  city,
  state,
  pincode,
  orderNotes,
}) {
  const cleanName = String(fullName || "").trim();
  const cleanEmail = String(email || "").trim().toLowerCase();
  const rawPhone = String(phone || "").trim();
  const cleanPhone = rawPhone.replace(/^(\+91|91|0)/, "").replace(/[\s-]/g, "");
  const cleanAddress = String(address || "").trim();
  const cleanCity = String(city || "").trim();
  const cleanState = String(state || "").trim();
  const cleanPincode = String(pincode || "").trim();
  const cleanNotes = String(orderNotes || "").trim().slice(0, 500);

  if (!cleanName || cleanName.length < 2) {
    return { error: "Please enter your full name (minimum 2 characters)." };
  }
  if (!/^[A-Za-z\s.'-]+$/.test(cleanName)) {
    return { error: "Full name contains invalid characters." };
  }
  if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
    return { error: "Please provide a valid 10-digit Indian mobile number." };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
    return { error: "Please provide a valid email address." };
  }
  if (!cleanAddress || cleanAddress.length < 5) {
    return {
      error: "Please enter a complete delivery address (minimum 5 characters).",
    };
  }
  if (!cleanCity) {
    return { error: "Please provide a valid delivery city." };
  }
  if (!cleanState) {
    return { error: "Please provide a valid delivery state." };
  }
  if (!/^[1-9]\d{5}$/.test(cleanPincode)) {
    return { error: "Please provide a valid 6-digit Indian PIN code." };
  }

  return {
    validDetails: {
      fullName: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      address: cleanAddress,
      city: cleanCity,
      state: cleanState,
      pincode: cleanPincode,
      orderNotes: cleanNotes,
    },
  };
}

// @desc    Create Cashfree Order & Payment Session
// @route   POST /api/orders/create-cashfree-order
// @access  Private
export const createCashfreeOrder = async (req, res) => {
  if (blockDisabledOnlinePayments(res)) return;

  let cfConfig;
  try {
    cfConfig = getCashfreeConfig();
  } catch (err) {
    console.error("Cashfree configuration error:", err.message);
    return res.status(503).json({
      message:
        "Cashfree payment gateway is not configured on the server.",
    });
  }

  const client = await pool.connect();
  let released = false;

  try {
    const validation = validateCustomerAndShippingDetails(req.body);
    if (validation.error) {
      return res.status(400).json({ message: validation.error });
    }
    const customer = validation.validDetails;
    const { items, promoCode } = req.body;
    if (!Array.isArray(items) || !items.length) {
      return res.status(400).json({ message: "Cart is empty." });
    }

    const normalizedPromo = normalizePromoCode(promoCode);
    const paymentMode = cfConfig.paymentMode;
    const fingerprint = crypto
      .createHash("sha256")
      .update(
        JSON.stringify([
          customer,
          normalizedPromo,
          items.map((i) => [
            i.variantId,
            i.partialBottleId || i.discoverySetId || i.productId || i.id,
            i.size_ml,
            Number(i.quantity),
          ]),
        ])
      )
      .digest("hex");

    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(7301, $1)", [req.user.id]);

    const existing = await client.query(
      `SELECT * FROM orders
       WHERE user_id = $1 AND checkout_key = $2 AND payment_mode = $3
         AND order_status = 'Awaiting payment' AND cashfree_order_id IS NOT NULL
         AND payment_hold_until > clock_timestamp()
       ORDER BY id DESC LIMIT 1 FOR UPDATE`,
      [req.user.id, fingerprint, paymentMode]
    );

    let order = existing.rows[0];
    if (order) {
      await client.query("COMMIT");
      client.release();
      released = true;
      return retrySavedPayment({ ...req, params: { id: order.id } }, res);
    }

    let cart;
    try {
      cart = await validateAndCalculateCart(client, items, {
        promoCode: normalizedPromo,
        userId: req.user.id,
        customerEmail: customer.email,
      });
    } catch (error) {
      await client.query("ROLLBACK");
      return res.status(400).json({ message: error.message });
    }

    const reference = "TDB-" + crypto.randomUUID();
    const saved = await client.query(
      `INSERT INTO orders (
         order_number, user_id, customer_name, customer_email, customer_phone,
         shipping_address, city, state, pincode, order_notes,
         subtotal, shipping_fee, total_amount,
         promo_code, promo_discount_amount,
         payment_method, payment_gateway, order_status, payment_status,
         checkout_key, payment_hold_until, payment_mode
       )
       VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,
         'Online (Cashfree)','cashfree','Awaiting payment','Pending',
         $16,clock_timestamp() + interval '15 minutes',$17
       ) RETURNING *`,
      [
        reference,
        req.user.id,
        customer.fullName,
        customer.email,
        customer.phone,
        customer.address,
        customer.city,
        customer.state,
        customer.pincode,
        customer.orderNotes,
        cart.subtotal,
        cart.shippingFee,
        cart.total,
        cart.promoCode,
        cart.promoDiscountAmount || 0,
        fingerprint,
        paymentMode,
      ]
    );
    order = saved.rows[0];

    for (const item of cart.validatedItems) {
      if (item.itemType === "discovery_set") {
        await client.query(
          `INSERT INTO order_items (order_id,variant_id,product_id,product_name,size_ml,variant_type,price,quantity,image_url,item_type,discovery_set_id,selected_products,selected_size_ml,total_volume_ml)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14)`,
          [
            order.id,
            null,
            null,
            item.name,
            item.size_ml,
            "discovery_set",
            item.price,
            item.quantity,
            item.image_url,
            "discovery_set",
            item.discoverySetId,
            JSON.stringify(item.selectedProducts || []),
            item.selectedSizeMl ?? null,
            item.totalVolumeMl ?? null,
          ]
        );
      } else if (item.itemType === "partial_bottle") {
        await client.query(
          `INSERT INTO order_items (order_id,variant_id,product_id,product_name,size_ml,variant_type,price,quantity,image_url,item_type,partial_bottle_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [
            order.id,
            null,
            null,
            item.name,
            item.size_ml,
            "partial_bottle",
            item.price,
            item.quantity,
            item.image_url,
            "partial_bottle",
            item.partialBottleId,
          ]
        );
      } else {
        await client.query(
          `INSERT INTO order_items (order_id,variant_id,product_id,product_name,size_ml,variant_type,price,quantity,image_url)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [
            order.id,
            item.variantId,
            item.productId,
            item.name,
            item.size_ml,
            normalizeVariantType(item.variant_type),
            item.price,
            item.quantity,
            item.image_url,
          ]
        );
      }
    }

    const cfOrderId = `TDB_${order.id}_${crypto.randomBytes(4).toString("hex")}`;
    const frontendBase = resolveFrontendBaseUrl(req);
    const returnUrl = `${frontendBase}/checkout?cf_order_id={order_id}`;
    const notifyUrl = process.env.CASHFREE_NOTIFY_URL?.trim() || undefined;

    const gateway = await createCashfreeGatewayOrder({
      orderId: cfOrderId,
      amount: Number(order.total_amount),
      currency: "INR",
      customerDetails: {
        customerId: `cust_${req.user.id}`,
        customerName: customer.fullName,
        customerEmail: customer.email,
        customerPhone: customer.phone,
      },
      returnUrl,
      notifyUrl,
      orderNote: `The Decant Bar Order ${reference}`,
    });

    if (!gateway?.payment_session_id) {
      throw new Error("Cashfree did not return a payment session.");
    }

    await client.query(
      `UPDATE orders
       SET cashfree_order_id = $1, payment_session_id = $2, updated_at = NOW()
       WHERE id = $3`,
      [gateway.order_id || cfOrderId, gateway.payment_session_id, order.id]
    );

    await recordOrderEvent({
      orderId: order.id,
      eventType: "order_placed",
      title: "Order Placed",
      description: `Order ${order.order_number} initiated for ₹${order.total_amount}.`,
      actorType: "customer",
      actorId: req.user.id,
      client,
    });

    await client.query("COMMIT");

    return res.json({
      orderNumber: order.order_number,
      orderId: gateway.order_id || cfOrderId,
      dbOrderId: order.id,
      paymentSessionId: gateway.payment_session_id,
      environment: cfConfig.environment,
      amount: Math.round(Number(order.total_amount) * 100),
      currency: "INR",
      subtotal: Number(order.subtotal),
      discountAmount: Math.max(
        0,
        Number(order.subtotal) +
        Number(order.shipping_fee) -
        Number(order.total_amount)
      ),
      promoCode: order.promo_code || null,
      promoDiscountAmount: Number(order.promo_discount_amount || 0),
      shippingFee: Number(order.shipping_fee),
      total: Number(order.total_amount),
    });
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Ignore rollback errors if connection already reset
    }
    console.error("Could not start Cashfree Sandbox checkout:", error.message);
    return res
      .status(502)
      .json({ message: "Unable to start payment. Please try again." });
  } finally {
    if (!released) client.release();
  }
};

// @desc    Verify Cashfree Payment Status directly from Cashfree Sandbox API
// @route   POST /api/orders/verify-payment
// @access  Private
export async function verifyPaymentAndCreateOrder(req, res) {
  const lookupId = String(
    req.body?.orderId ||
    req.body?.cashfree_order_id ||
    req.body?.orderNumber ||
    ""
  ).trim();

  if (!lookupId) {
    return res.status(400).json({ message: "Order reference is required." });
  }

  try {
    getCashfreeConfig();
  } catch {
    return res.status(503).json({
      message: "Cashfree Sandbox gateway is not configured.",
    });
  }

  try {
    const savedRes = await pool.query(
      `SELECT * FROM orders
       WHERE (cashfree_order_id = $1 OR order_number = $1)
         AND user_id = $2
       LIMIT 1`,
      [lookupId, req.user.id]
    );
    const order = savedRes.rows[0];
    if (!order || !order.cashfree_order_id) {
      return res.status(404).json({ message: "Saved checkout not found." });
    }

    const [cfOrder, cfPayments] = await Promise.all([
      fetchCashfreeOrder(order.cashfree_order_id),
      fetchCashfreePayments(order.cashfree_order_id),
    ]);

    const successPayment = cfPayments.find(
      (p) => String(p.payment_status).toUpperCase() === "SUCCESS"
    );

    if (
      successPayment &&
      String(cfOrder?.order_status).toUpperCase() === "PAID"
    ) {
      return await confirmCashfreePayment(
        order.cashfree_order_id,
        successPayment,
        req.user.id,
        res
      );
    }

    const sortedPayments = [...cfPayments].sort(
      (a, b) =>
        new Date(b.payment_time || 0).getTime() -
        new Date(a.payment_time || 0).getTime()
    );
    const latest = sortedPayments[0];
    const latestStatus = String(latest?.payment_status || "").toUpperCase();
    const orderStatusUpper = String(cfOrder?.order_status || "").toUpperCase();

    if (
      latestStatus === "PENDING" ||
      (orderStatusUpper === "PAID" && !successPayment)
    ) {
      return res.status(202).json({
        status: "PENDING",
        orderNumber: order.order_number,
        orderId: order.cashfree_order_id,
        message:
          "Your payment is currently processing. Please wait a moment or check My Orders before paying again.",
      });
    }

    if (orderStatusUpper === "EXPIRED") {
      await pool.query(
        `UPDATE orders SET payment_status = 'Failed', updated_at = NOW()
         WHERE id = $1 AND order_status = 'Awaiting payment' AND payment_status <> 'Paid'`,
        [order.id]
      );
      return res.status(402).json({
        status: "EXPIRED",
        orderNumber: order.order_number,
        orderId: order.cashfree_order_id,
        message:
          "Your payment session expired. Your order is saved and you can retry payment.",
      });
    }

    if (["FAILED", "CANCELLED", "USER_DROPPED", "VOID"].includes(latestStatus)) {
      await pool.query(
        `UPDATE orders SET payment_status = 'Failed',
           cashfree_payment_id = COALESCE($2, cashfree_payment_id),
           updated_at = NOW()
         WHERE id = $1 AND order_status = 'Awaiting payment' AND payment_status <> 'Paid'`,
        [order.id, latest?.cf_payment_id ? String(latest.cf_payment_id) : null]
      );
      const isCancelled =
        latestStatus === "USER_DROPPED" || latestStatus === "CANCELLED";
      return res.status(402).json({
        status: isCancelled ? "CANCELLED" : "FAILED",
        orderNumber: order.order_number,
        orderId: order.cashfree_order_id,
        message: isCancelled
          ? `Payment was cancelled. Your order ${order.order_number} is saved and you can retry below.`
          : latest?.payment_message ||
          `Payment failed. Your order ${order.order_number} is saved and you can retry below.`,
      });
    }

    return res.status(402).json({
      status: "CANCELLED",
      orderNumber: order.order_number,
      orderId: order.cashfree_order_id,
      message: `Payment was not completed. Your order ${order.order_number} is saved. You can retry payment below.`,
    });
  } catch (error) {
    console.error("Cashfree verification lookup error:", error.message);
    return res.status(503).json({
      message: "Checking your payment. See My orders before paying again.",
    });
  }
}

// @desc    Receive Cashfree Sandbox Webhook
// @route   POST /api/orders/cashfree-webhook
// @access  Public (Signed by Cashfree)
export async function receiveCashfreeWebhook(req, res) {
  try {
    getCashfreeConfig();
  } catch {
    return res.sendStatus(503);
  }

  const signature = req.get("x-webhook-signature");
  const timestamp = req.get("x-webhook-timestamp");
  if (
    !Buffer.isBuffer(req.body) ||
    !verifyCashfreeWebhookSignature({
      rawBody: req.body,
      timestamp,
      signature,
    })
  ) {
    return res.sendStatus(401);
  }

  let event;
  try {
    event = JSON.parse(req.body.toString("utf8"));
  } catch {
    return res.sendStatus(400);
  }

  const eventType = String(event?.type || "").toUpperCase();
  const cfOrderId = event?.data?.order?.order_id;
  const cfPayment = event?.data?.payment;

  if (!cfOrderId || !cfPayment?.cf_payment_id) {
    return res.sendStatus(204);
  }

  if (eventType === "PAYMENT_SUCCESS_WEBHOOK") {
    if (String(cfPayment.payment_status).toUpperCase() !== "SUCCESS") {
      return res.sendStatus(400);
    }
    return confirmCashfreePayment(cfOrderId, cfPayment, null, res);
  }

  if (
    ["PAYMENT_FAILED_WEBHOOK", "PAYMENT_USER_DROPPED_WEBHOOK"].includes(
      eventType
    )
  ) {
    await pool.query(
      `UPDATE orders
       SET payment_status = 'Failed',
           cashfree_payment_id = COALESCE($2, cashfree_payment_id),
           updated_at = NOW()
       WHERE cashfree_order_id = $1
         AND order_status = 'Awaiting payment'
         AND payment_status <> 'Paid'`,
      [cfOrderId, String(cfPayment.cf_payment_id)]
    );
    return res.sendStatus(204);
  }

  return res.sendStatus(204);
}

// Both the signed webhook and the customer's return update the same locked order.
async function confirmCashfreePayment(cfOrderId, cfPayment, userId, res) {
  const cfPaymentId = String(cfPayment.cf_payment_id);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const saved = await client.query(
      `SELECT * FROM orders WHERE cashfree_order_id = $1
       AND ($2::integer IS NULL OR user_id = $2) FOR UPDATE`,
      [cfOrderId, userId]
    );
    const order = saved.rows[0];
    if (!order) {
      await client.query("ROLLBACK");
      return res.status(404).json({ message: "Saved checkout not found." });
    }

    const paidPaise = Math.round(Number(cfPayment.payment_amount) * 100);
    const expectedPaise = Math.round(Number(order.total_amount) * 100);
    if (
      String(cfPayment.payment_currency).toUpperCase() !== "INR" ||
      paidPaise !== expectedPaise ||
      String(cfPayment.payment_status).toUpperCase() !== "SUCCESS"
    ) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        message: "Checking your payment. See My orders before paying again.",
      });
    }

    const lines = await client.query(
      `SELECT variant_id AS "variantId", product_id AS "productId", product_name AS name,
              size_ml, COALESCE(variant_type, 'sample') AS variant_type,
              COALESCE(item_type, 'product') AS item_type,
              discovery_set_id, partial_bottle_id, selected_products, selected_size_ml, total_volume_ml,
              price, quantity, image_url
       FROM order_items WHERE order_id = $1 ORDER BY variant_id NULLS LAST, id ASC`,
      [order.id]
    );
    const validatedItems = lines.rows;

    const alreadyPaid =
      Boolean(order.cashfree_payment_id) &&
      ["Paid", "Refunded", "Partially refunded"].includes(order.payment_status);

    if (alreadyPaid && order.cashfree_payment_id !== cfPaymentId) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        message: "This order already has a different payment. Contact support.",
      });
    }

    if (!alreadyPaid) {
      let stockAvailable =
        order.order_status === "Awaiting payment" && validatedItems.length > 0;
      for (const item of validatedItems) {
        if (item.item_type === "discovery_set" || item.variant_type === "discovery_set") {
          continue;
        }
        if (item.item_type === "partial_bottle" || item.variant_type === "partial_bottle") {
          if (
            !item.partial_bottle_id ||
            (await availablePartialBottleStock(client, item.partial_bottle_id, order.id)) <
              item.quantity
          ) {
            stockAvailable = false;
          }
          continue;
        }
        if (
          !item.variantId ||
          (await availableStock(client, item.variantId, order.id)) <
          item.quantity
        ) {
          stockAvailable = false;
        }
      }
      order.order_status = stockAvailable ? "Confirmed" : "Stock review";
      order.payment_status = "Paid";
      order.payment_method = formatCashfreePaymentMethod(cfPayment);

      if (stockAvailable) {
        for (const item of validatedItems) {
          if (item.item_type === "discovery_set" || item.variant_type === "discovery_set") {
            continue;
          }
          if (item.item_type === "partial_bottle" || item.variant_type === "partial_bottle") {
            if (item.partial_bottle_id) {
              await client.query(
                "UPDATE partial_bottles SET stock = stock - $1, updated_at = NOW() WHERE id = $2",
                [item.quantity, item.partial_bottle_id]
              );
            }
            continue;
          }
          if (!item.variantId) continue;
          await client.query(
            "UPDATE product_variants SET stock = stock - $1 WHERE id = $2",
            [item.quantity, item.variantId]
          );
        }
      }

      const cfConfig = getCashfreeConfig();
      await client.query(
        `UPDATE orders
         SET order_status = $1,
             payment_status = 'Paid',
             cashfree_payment_id = $2,
             payment_hold_until = NULL,
             payment_method = $4,
             payment_gateway = 'cashfree',
             payment_mode = COALESCE(payment_mode, $5),
             paid_at = COALESCE(paid_at, NOW()),
             updated_at = NOW()
         WHERE id = $3`,
        [order.order_status, cfPaymentId, order.id, order.payment_method, cfConfig.paymentMode]
      );

      if (order.promo_code) {
        await incrementPromoUsage(client, order.promo_code);
      }

      await client.query(
        `UPDATE users SET address = COALESCE(address,$1), city = COALESCE(city,$2),
         state = COALESCE(state,$3), pincode = COALESCE(pincode,$4), phone = COALESCE(phone,$5)
         WHERE id = $6`,
        [
          order.shipping_address,
          order.city,
          order.state,
          order.pincode,
          order.customer_phone,
          order.user_id,
        ]
      );

      await recordOrderEvent({
        orderId: order.id,
        eventType: "payment_received",
        title: "Payment Verified",
        description: `Verified via ${order.payment_method} (Ref: ${cfPaymentId}).`,
        actorType: "gateway",
        client,
      });

      await recordOrderEvent({
        orderId: order.id,
        eventType: order.order_status === "Confirmed" ? "order_confirmed" : "stock_review",
        title: order.order_status === "Confirmed" ? "Order Confirmed" : "Stock Review Required",
        description:
          order.order_status === "Confirmed"
            ? "Payment verified and stock allocated."
            : "Payment received, awaiting manual stock review.",
        actorType: "system",
        client,
      });
    }

    await client.query("COMMIT");

    if (order.order_status === "Stock review") {
      if (userId === null) return res.sendStatus(204);
      return res.status(409).json({
        message: `Payment received for ${order.order_number}. Stock needs staff review. Please contact support and do not pay again.`,
      });
    }

    invalidateProductCache();
    await sendOrderConfirmationEmail(order.id, { client });
    await sendOrderLifecycleEmail(order.id, "payment_received", { client });

    if (userId === null) return res.sendStatus(204);
    return res.status(201).json({
      status: "PAID",
      message: "Payment verified and order placed successfully.",
      order: {
        id: order.id,
        orderNumber: order.order_number,
        cashfreeOrderId: order.cashfree_order_id,
        cashfreePaymentId: cfPaymentId,
        customerName: order.customer_name,
        customerEmail: order.customer_email,
        customerPhone: order.customer_phone,
        shippingAddress: order.shipping_address,
        city: order.city,
        state: order.state,
        pincode: order.pincode,
        paymentMethod: order.payment_method,
        paymentStatus: order.payment_status,
        subtotal: order.subtotal,
        discountAmount: Math.max(
          0,
          Number(order.subtotal) +
          Number(order.shipping_fee) -
          Number(order.total_amount)
        ),
        promoCode: order.promo_code || null,
        promoDiscountAmount: Number(order.promo_discount_amount || 0),
        shippingFee: order.shipping_fee,
        total: order.total_amount,
        status: order.order_status,
        createdAt: order.created_at,
        items: validatedItems,
      },
    });
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // ignore
    }
    console.error("Order verification & confirmation error:", error);
    return res
      .status(500)
      .json({ message: "Failed to confirm order. Please contact support." });
  } finally {
    client.release();
  }
}

// Reopen or recreate a Cashfree session for an Awaiting payment order.
export async function retrySavedPayment(req, res) {
  if (blockDisabledOnlinePayments(res)) return;

  let cfConfig;
  try {
    cfConfig = getCashfreeConfig();
  } catch {
    return res.status(503).json({
      message: "Cashfree payment gateway is not configured.",
    });
  }

  const client = await pool.connect();
  let released = false;
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      "SELECT * FROM orders WHERE id = $1 AND user_id = $2 FOR UPDATE",
      [req.params.id, req.user.id]
    );
    const order = rows[0];
    if (
      !order ||
      order.order_status !== "Awaiting payment" ||
      !order.cashfree_order_id
    ) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        message: "Check the latest order status before paying again.",
      });
    }

    if (order.payment_mode && order.payment_mode !== cfConfig.paymentMode) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        message:
          "This order belongs to a different payment environment. Contact support.",
      });
    }

    const [cfOrder, cfPayments] = await Promise.all([
      fetchCashfreeOrder(order.cashfree_order_id),
      fetchCashfreePayments(order.cashfree_order_id),
    ]);

    const successPayment = cfPayments.find(
      (p) => String(p.payment_status).toUpperCase() === "SUCCESS"
    );
    if (
      successPayment &&
      String(cfOrder?.order_status).toUpperCase() === "PAID"
    ) {
      await client.query("ROLLBACK");
      client.release();
      released = true;
      return confirmCashfreePayment(
        order.cashfree_order_id,
        successPayment,
        req.user.id,
        res
      );
    }

    if (
      cfPayments.some(
        (p) => String(p.payment_status).toUpperCase() === "PENDING"
      )
    ) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        message: "Your payment is being checked. Please do not pay again.",
      });
    }

    const lines = await client.query(
      "SELECT variant_id, quantity FROM order_items WHERE order_id = $1 ORDER BY variant_id",
      [order.id]
    );
    for (const line of lines.rows) {
      const available = await availableStock(client, line.variant_id, order.id);
      const variant = await client.query(
        "SELECT active FROM product_variants WHERE id = $1",
        [line.variant_id]
      );
      if (available < line.quantity || variant.rows[0]?.active === false) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          message:
            "This size is unavailable. Your order has not been charged by this retry.",
        });
      }
    }

    let activeCfOrderId = order.cashfree_order_id;
    let activeSessionId = order.payment_session_id;
    const isExpiredOrClosed =
      String(cfOrder?.order_status || "").toUpperCase() !== "ACTIVE" ||
      !activeSessionId;

    if (isExpiredOrClosed) {
      const newCfOrderId = `TDB_${order.id}_${crypto
        .randomBytes(4)
        .toString("hex")}`;
      const frontendBase = resolveFrontendBaseUrl(req);
      const returnPath =
        req.body?.returnTarget === "account" ? "/account" : "/checkout";
      const gateway = await createCashfreeGatewayOrder({
        orderId: newCfOrderId,
        amount: Number(order.total_amount),
        currency: "INR",
        customerDetails: {
          customerId: `cust_${req.user.id}`,
          customerName: order.customer_name,
          customerEmail: order.customer_email,
          customerPhone: order.customer_phone,
        },
        returnUrl: `${frontendBase}${returnPath}?cf_order_id={order_id}`,
        notifyUrl: process.env.CASHFREE_NOTIFY_URL?.trim() || undefined,
        orderNote: `The Decant Bar Retry ${order.order_number}`,
      });
      activeCfOrderId = gateway.order_id || newCfOrderId;
      activeSessionId = gateway.payment_session_id;
      await client.query(
        `UPDATE orders
         SET cashfree_order_id = $1, payment_session_id = $2,
             payment_hold_until = NOW() + interval '15 minutes', updated_at = NOW()
         WHERE id = $3`,
        [activeCfOrderId, activeSessionId, order.id]
      );
    } else {
      await client.query(
        "UPDATE orders SET payment_hold_until = NOW() + interval '15 minutes', updated_at = NOW() WHERE id = $1",
        [order.id]
      );
    }

    await client.query("COMMIT");
    return res.json({
      orderId: activeCfOrderId,
      orderNumber: order.order_number,
      paymentSessionId: activeSessionId,
      environment: cfConfig.environment,
      amount: Math.round(Number(order.total_amount) * 100),
      currency: "INR",
    });
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // ignore
    }
    console.error("Cashfree retry error:", err.message);
    return res.status(503).json({
      message: "Unable to check your payment. Please try checking later.",
    });
  } finally {
    if (!released) client.release();
  }
}

// Read-only gateway lookup; never initiates a charge or refund.
export async function checkAdminPayment(
  req,
  res,
  { background = false } = {}
) {
  try {
    const saved = await pool.query("SELECT * FROM orders WHERE id = $1", [
      req.params.id,
    ]);
    const order = saved.rows[0];
    if (!order) {
      return res.status(404).json({ message: "Order not found." });
    }

    if (!order.cashfree_order_id) {
      if (order.razorpay_order_id) {
        return res.json({
          message:
            "Historical Razorpay order. Gateway lookups are disabled after Cashfree migration.",
        });
      }
      return res
        .status(404)
        .json({ message: "No Cashfree order is recorded." });
    }

    let cfConfig;
    try {
      cfConfig = getCashfreeConfig();
    } catch {
      return res
        .status(503)
        .json({ message: "Cashfree is not configured." });
    }

    if (order.payment_mode && order.payment_mode !== cfConfig.paymentMode) {
      return res.status(409).json({
        message: `Use the matching ${cfConfig.environment} environment to check this order.`,
      });
    }

    const [cfOrder, cfPayments, cfRefunds] = await Promise.all([
      fetchCashfreeOrder(order.cashfree_order_id),
      fetchCashfreePayments(order.cashfree_order_id),
      fetchCashfreeRefunds(order.cashfree_order_id).catch(() => []),
    ]);

    const successPayment = cfPayments.find(
      (p) => String(p.payment_status).toUpperCase() === "SUCCESS"
    );

    if (!successPayment) {
      const hasFailed =
        cfPayments.length > 0 &&
        cfPayments.every((p) =>
          ["FAILED", "CANCELLED", "USER_DROPPED", "VOID"].includes(
            String(p.payment_status).toUpperCase()
          )
        );
      if (hasFailed || String(cfOrder?.order_status).toUpperCase() === "EXPIRED") {
        await pool.query(
          "UPDATE orders SET payment_status = 'Failed', updated_at = NOW() WHERE id = $1 AND order_status = 'Awaiting payment'",
          [order.id]
        );
      }
      return res.json({
        message: "Checked with Cashfree Sandbox. No successful payment was found.",
      });
    }

    if (
      String(successPayment.payment_currency).toUpperCase() !== "INR" ||
      Math.round(Number(successPayment.payment_amount) * 100) !==
      Math.round(Number(order.total_amount) * 100)
    ) {
      return res.status(409).json({
        message: "Payment details do not match. Contact Cashfree support.",
      });
    }

    const totalRefunded = cfRefunds
      .filter((r) => String(r.refund_status).toUpperCase() === "SUCCESS")
      .reduce((sum, r) => sum + Number(r.refund_amount || 0), 0);

    if (totalRefunded > 0) {
      const orderTotal = Number(order.total_amount);
      const isFullRefund = Math.abs(totalRefunded - orderTotal) < 0.01;
      const refundStatusValue = isFullRefund ? "Refunded" : "Partially refunded";
      await pool.query(
        `UPDATE orders
         SET payment_status = $1,
             refund_status = $1,
             refunded_amount = $2,
             cashfree_payment_id = $3,
             payment_hold_until = NULL,
             order_status = CASE WHEN order_status = 'Awaiting payment' THEN 'Stock review' ELSE order_status END,
             updated_at = NOW()
         WHERE id = $4 AND COALESCE(refunded_amount, 0) <= $2`,
        [
          refundStatusValue,
          totalRefunded,
          String(successPayment.cf_payment_id),
          order.id,
        ]
      );
      await recordOrderEvent({
        orderId: order.id,
        eventType: "refund_update",
        title: refundStatusValue,
        description: `Gateway confirmed refund of ₹${totalRefunded.toFixed(2)}.`,
        actorType: "gateway",
      });
      return res.json({
        message:
          "Refund status updated from Cashfree. Review fulfillment and returned stock separately.",
      });
    }

    return confirmCashfreePayment(
      order.cashfree_order_id,
      successPayment,
      background ? null : order.user_id,
      res
    );
  } catch (err) {
    console.error("checkAdminPayment error:", err.message);
    return res.status(503).json({
      message: "Could not check Cashfree Sandbox. Please try again later.",
    });
  }
}

// @desc    Create Cash on Delivery (COD) Order (Deprecated / Disabled)
export const createCodOrder = async (req, res) => {
  return res.status(400).json({
    message:
      "Cash on Delivery is no longer available. Please complete your purchase using online payment.",
  });
};

/**
 * Universal order placement handler.
 */
export const handlePlaceOrder = async (req, res) => {
  const method = String(req.body?.paymentMethod || "").toLowerCase().trim();
  if (method === "cod" || method === "cash on delivery") {
    return res.status(400).json({
      message:
        "Cash on Delivery is no longer available. Please complete your purchase using online payment.",
    });
  }
  return verifyPaymentAndCreateOrder(req, res);
};

export const createOrder = handlePlaceOrder;

// @desc    Get order history for logged-in user
export const getMyOrders = async (req, res) => {
  try {
    const result = await pool.query(
      `
      SELECT
        o.*,
        COALESCE(
          json_agg(
            json_build_object(
              'id', oi.id,
              'product_id', oi.product_id,
              'name', oi.product_name,
              'size_ml', oi.size_ml,
              'variant_type', COALESCE(oi.variant_type, 'sample'),
              'item_type', COALESCE(oi.item_type, 'product'),
              'discovery_set_id', oi.discovery_set_id,
              'selected_products', oi.selected_products,
              'selected_size_ml', oi.selected_size_ml,
              'total_volume_ml', oi.total_volume_ml,
              'price', oi.price,
              'quantity', oi.quantity,
              'image_url', oi.image_url
            )
          ) FILTER (WHERE oi.id IS NOT NULL),
          '[]'::json
        ) AS items,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', ot.id,
                'event_type', ot.event_type,
                'title', ot.title,
                'description', ot.description,
                'created_at', ot.created_at
              )
              ORDER BY ot.created_at ASC, ot.id ASC
            )
            FROM order_timeline ot
            WHERE ot.order_id = o.id
          ),
          '[]'::json
        ) AS timeline
      FROM orders o
      LEFT JOIN order_items oi ON o.id = oi.order_id
      WHERE o.user_id = $1
      GROUP BY o.id
      ORDER BY o.created_at DESC
      `,
      [req.user.id]
    );

    const enriched = result.rows.map((row) => ({
      ...row,
      tracking_url: getCourierTrackingUrl(row.courier_name, row.tracking_number),
    }));

    res.json(enriched);
  } catch (error) {
    console.error("Get my orders error:", error);
    res.status(500).json({ message: "Failed to fetch order history." });
  }
};

// @desc    Get single order by ID
export const getOrderById = async (req, res) => {
  try {
    const { id } = req.params;
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0 || !/^\d+$/.test(String(id).trim())) {
      return res.status(404).json({ message: "Order not found." });
    }
    const result = await pool.query(
      `
      SELECT
        o.*,
        COALESCE(
          json_agg(
            json_build_object(
              'id', oi.id,
              'product_id', oi.product_id,
              'name', oi.product_name,
              'size_ml', oi.size_ml,
              'variant_type', COALESCE(oi.variant_type, 'sample'),
              'item_type', COALESCE(oi.item_type, 'product'),
              'discovery_set_id', oi.discovery_set_id,
              'selected_products', oi.selected_products,
              'selected_size_ml', oi.selected_size_ml,
              'total_volume_ml', oi.total_volume_ml,
              'price', oi.price,
              'quantity', oi.quantity,
              'image_url', oi.image_url
            )
          ) FILTER (WHERE oi.id IS NOT NULL),
          '[]'::json
        ) AS items
      FROM orders o
      LEFT JOIN order_items oi ON o.id = oi.order_id
      WHERE o.id = $1
      GROUP BY o.id
      `,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Order not found." });
    }

    const order = result.rows[0];
    const isOwner = Number(order.user_id) === Number(req.user.id);
    const isAdmin = Boolean(req.user.is_admin);

    if (!isOwner && !isAdmin) {
      return res.status(403).json({
        message: "Access denied. You can only view your own orders.",
      });
    }

    res.json(order);
  } catch (error) {
    console.error("Get order by ID error:", error);
    res.status(500).json({ message: "Failed to fetch order details." });
  }
};

export const resendOrderConfirmation = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await sendOrderConfirmationEmail(id, { forceResend: true });

    if (!result.success) {
      return res.status(400).json({
        message: result.error || "Failed to resend confirmation email.",
      });
    }

    res.json({
      message: `Confirmation email successfully sent for order ${result.orderNumber}.`,
      orderNumber: result.orderNumber,
      messageId: result.messageId,
    });
  } catch (error) {
    console.error("Resend confirmation email error:", error);
    res
      .status(500)
      .json({ message: "Server error resending confirmation email." });
  }
};
