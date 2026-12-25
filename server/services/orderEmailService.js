import pool from "../config/db.js";
import { sendEmail } from "./emailService.js";
import { getPrimaryAdminEmail } from "../config/adminConfig.js";
import { getCourierTrackingUrl } from "./orderLifecycleService.js";
import { formatVariantLabel } from "../utils/variantUtils.js";

const SUPPORT_EMAIL =
  process.env.SUPPORT_EMAIL ||
  process.env.ADMIN_EMAILS?.split(",")[0]?.trim() ||
  "thedecantbarofficial@gmail.com";

function getFrontendUrl() {
  return (
    process.env.FRONTEND_URL ||
    process.env.CLIENT_URL ||
    "https://thedecantbar.com"
  ).replace(/\/+$/, "");
}

function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatPrice(amount) {
  const num = Number(amount);
  if (Number.isNaN(num)) return "₹0";
  return `₹${num.toLocaleString("en-IN")}`;
}

function formatOrderDate(dateInput) {
  const d = dateInput ? new Date(dateInput) : new Date();
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function isValidEmail(email) {
  if (!email || typeof email !== "string") return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/**
 * Accurately classify an order's payment type from verified backend order fields.
 * Never treats "Cashfree" as Cash on Delivery, and never defaults unknown methods to COD.
 */
export function classifyOrderPayment(order = {}) {
  const rawMethod = String(order.payment_method || "").trim();
  const methodLower = rawMethod.toLowerCase();
  const rawStatus = String(order.payment_status || "").trim();
  const statusLower = rawStatus.toLowerCase();
  const gatewayLower = String(order.payment_gateway || "").trim().toLowerCase();

  const isPaidStatus = ["paid", "refunded", "partially refunded"].includes(statusLower);
  const hasOnlineGatewayProof =
    isPaidStatus ||
    Boolean(order.cashfree_payment_id) ||
    Boolean(order.cashfree_order_id) ||
    Boolean(order.razorpay_payment_id) ||
    Boolean(order.razorpay_order_id) ||
    gatewayLower === "cashfree" ||
    methodLower.includes("cashfree") ||
    methodLower.includes("razorpay") ||
    methodLower.includes("online");

  const isExplicitCod =
    !hasOnlineGatewayProof &&
    (methodLower === "cod" ||
      /\bcod\b/.test(methodLower) ||
      /\bcash\s+on\s+delivery\b/.test(methodLower));

  if (isExplicitCod) {
    return {
      kind: "cod",
      isCod: true,
      isOnlinePaid: false,
      paymentMethodLabel: "Cash on Delivery",
      paymentStatusLabel:
        rawStatus && statusLower !== "pending" ? rawStatus : "Pending / Unpaid",
      customerStatusLabel:
        statusLower === "paid" ? "Paid (Collected)" : "Due upon Delivery",
      adminSubjectPrefix: "New COD Order Received",
      adminHeading: "The Decant Bar · New COD Order Received",
    };
  }

  if (isPaidStatus) {
    return {
      kind: "paid_online",
      isCod: false,
      isOnlinePaid: true,
      paymentMethodLabel:
        rawMethod ||
        (gatewayLower === "cashfree" ? "Online (Cashfree)" : "Online Payment"),
      paymentStatusLabel: rawStatus ? rawStatus.toUpperCase() : "PAID",
      customerStatusLabel: rawStatus || "Paid",
      adminSubjectPrefix: "New Paid Order Received",
      adminHeading: "New Online Payment Order Received",
    };
  }

  return {
    kind: "generic",
    isCod: false,
    isOnlinePaid: false,
    paymentMethodLabel: rawMethod || "Online Payment",
    paymentStatusLabel: rawStatus || "Pending",
    customerStatusLabel: rawStatus || "Pending",
    adminSubjectPrefix: "New Order Received",
    adminHeading: "New Order Received",
  };
}

function formatMlCompact(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return "";
  return Number.isInteger(num) ? `${num}ml` : `${parseFloat(num.toFixed(2))}ml`;
}

function getDiscoverySetSummary(item) {
  const rawSelected = item.selected_products || item.selectedProducts;
  const list = Array.isArray(rawSelected) ? rawSelected : [];
  const sizeMl = Number(item.selected_size_ml ?? item.selectedSizeMl ?? list[0]?.size_ml);
  const sizeText = Number.isFinite(sizeMl) && sizeMl > 0 ? formatMlCompact(sizeMl) : "";
  const totalVol = Number(item.total_volume_ml ?? item.totalVolumeMl ?? (sizeMl > 0 ? list.length * sizeMl : NaN));
  const totalVolText = Number.isFinite(totalVol) && totalVol > 0 ? formatMlCompact(totalVol) : "";
  const entries = list.map((p, idx) => {
    const pName = typeof p === "string" ? p : p.name || "Fragrance";
    const pSize = typeof p === "object" && p?.size_ml ? formatMlCompact(p.size_ml) : sizeText;
    return `${idx + 1}. ${pName}${pSize ? ` – ${pSize}` : ""}`;
  });
  return { count: list.length || item.size_ml || 0, sizeText, totalVolText, entries };
}

function buildItemsTableHtml(items = []) {
  return (items || [])
    .map((item) => {
      const name = escapeHtml(item.product_name || item.name || "Luxury Fragrance");
      const isDiscoverySet = item.item_type === "discovery_set" || item.variant_type === "discovery_set";
      let variantHtml;
      if (isDiscoverySet) {
        const ds = getDiscoverySetSummary(item);
        const linesHtml = ds.entries.map((e) => `<div style="margin-top:2px;">${escapeHtml(e)}</div>`).join("");
        variantHtml = `Discovery Set${ds.totalVolText ? ` · Total volume: ${escapeHtml(ds.totalVolText)}` : ""}${linesHtml}`;
      } else {
        variantHtml = escapeHtml(formatVariantLabel(item.size_ml || 5, item.variant_type));
      }
      const qty = parseInt(item.quantity, 10) || 1;
      const unitPrice = formatPrice(item.price);
      const lineTotal = formatPrice((Number(item.price) || 0) * qty);

      return `
        <tr>
          <td style="padding: 14px 12px; border-bottom: 1px solid #262522; color: #f4efe6; font-family: Georgia, serif; font-size: 14px;">
            <strong style="color: #f4efe6; font-weight: 500;">${name}</strong>
            <div style="color: #8e8a82; font-size: 11px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; margin-top: 3px;">
              ${variantHtml}
            </div>
          </td>
          <td style="padding: 14px 8px; border-bottom: 1px solid #262522; text-align: center; color: #c5c1b9; font-size: 13px;">
            ${qty}
          </td>
          <td style="padding: 14px 8px; border-bottom: 1px solid #262522; text-align: right; color: #8e8a82; font-size: 13px;">
            ${unitPrice}
          </td>
          <td style="padding: 14px 12px; border-bottom: 1px solid #262522; text-align: right; color: #c6a15b; font-weight: 600; font-size: 13px;">
            ${lineTotal}
          </td>
        </tr>
      `;
    })
    .join("");
}

function renderLuxuryOrderEmail({
  badgeText,
  headline,
  greetingName,
  introHtml,
  highlightBoxHtml = "",
  order,
  items = [],
  ctaText = "View Your Order",
  ctaUrl,
  footerNoteHtml = "",
}) {
  const frontendUrl = getFrontendUrl();
  const targetCtaUrl = ctaUrl || `${frontendUrl}/account`;
  const orderNumber = escapeHtml(order.order_number || "");
  const orderDate = formatOrderDate(order.created_at);
  const paymentInfo = classifyOrderPayment(order);
  const formattedAddress = [
    order.shipping_address,
    order.city,
    order.state ? `${order.state} - ${order.pincode}` : order.pincode,
  ]
    .filter(Boolean)
    .map(escapeHtml)
    .join("<br />");

  const subtotalFormatted = formatPrice(order.subtotal);
  const shippingFeeNum = Number(order.shipping_fee) || 0;
  const shippingFormatted = shippingFeeNum === 0 ? "FREE" : formatPrice(shippingFeeNum);
  const discountNum = Math.max(
    0,
    (Number(order.subtotal) || 0) + shippingFeeNum - (Number(order.total_amount) || 0)
  );
  const discountFormatted = discountNum > 0 ? `-${formatPrice(discountNum)}` : null;
  const totalFormatted = formatPrice(order.total_amount);
  const paymentStatusColor = paymentInfo.isOnlinePaid ? "#4ade80" : "#e5c07b";

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(headline)} - The Decant Bar</title>
</head>
<body style="margin: 0; padding: 0; background-color: #0b0b0a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #f4efe6; -webkit-font-smoothing: antialiased;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #0b0b0a; padding: 28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="max-width: 600px; width: 100%; background-color: #131311; border: 1px solid rgba(198, 161, 91, 0.25); border-radius: 12px; overflow: hidden;">
          <tr>
            <td style="padding: 32px 30px 24px 30px; text-align: center; border-bottom: 1px solid rgba(198, 161, 91, 0.15); background: linear-gradient(180deg, #181714 0%, #131311 100%);">
              <div style="font-size: 10px; letter-spacing: 0.35em; text-transform: uppercase; color: #c6a15b; margin-bottom: 8px;">
                ✦ HAUTE PARFUMERIE ✦
              </div>
              <div style="font-family: Georgia, 'Times New Roman', serif; font-size: 26px; letter-spacing: 0.22em; text-transform: uppercase; color: #f4efe6; font-weight: 400;">
                THE DECANT BAR
              </div>
              <div style="width: 80px; height: 1px; background-color: #c6a15b; margin: 16px auto 0 auto; opacity: 0.6;"></div>
            </td>
          </tr>

          <tr>
            <td style="padding: 30px 30px 20px 30px; text-align: center;">
              <div style="display: inline-block; padding: 5px 14px; border-radius: 50px; background-color: rgba(198, 161, 91, 0.12); border: 1px solid rgba(198, 161, 91, 0.35); color: #c6a15b; font-size: 11px; letter-spacing: 0.15em; text-transform: uppercase; margin-bottom: 14px;">
                ${escapeHtml(badgeText)}
              </div>
              <h1 style="margin: 0; font-family: Georgia, 'Times New Roman', serif; font-size: 24px; font-weight: 400; color: #f4efe6;">
                ${escapeHtml(headline)}
              </h1>
              <p style="margin: 12px 0 0 0; font-size: 14px; color: #c5c1b9; line-height: 1.6;">
                Dear <strong style="color: #f4efe6;">${escapeHtml(greetingName || "Valued Customer")}</strong>,<br />
                ${introHtml}
              </p>
            </td>
          </tr>

          ${highlightBoxHtml ? `<tr><td style="padding: 0 30px 22px 30px;">${highlightBoxHtml}</td></tr>` : ""}

          <tr>
            <td style="padding: 0 30px 24px 30px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #171715; border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 8px;">
                <tr>
                  <td style="padding: 16px 20px; border-bottom: 1px solid rgba(255, 255, 255, 0.06);">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td style="font-size: 12px; color: #8e8a82; text-transform: uppercase; letter-spacing: 0.1em;">
                          Order Number
                        </td>
                        <td align="right" style="font-size: 14px; font-weight: 600; color: #c6a15b; font-family: monospace;">
                          ${orderNumber}
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 12px 20px;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td style="font-size: 12px; color: #8e8a82; text-transform: uppercase; letter-spacing: 0.1em;">
                          Placed On
                        </td>
                        <td align="right" style="font-size: 13px; color: #f4efe6;">
                          ${orderDate}
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          ${
            items.length > 0
              ? `<tr>
                  <td style="padding: 0 30px 24px 30px;">
                    <h2 style="margin: 0 0 12px 0; font-size: 12px; letter-spacing: 0.15em; text-transform: uppercase; color: #c6a15b; font-weight: 600;">
                      Order Summary
                    </h2>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #171715; border-radius: 8px; overflow: hidden; border: 1px solid rgba(255, 255, 255, 0.06);">
                      <thead>
                        <tr style="background-color: #1b1b18;">
                          <th align="left" style="padding: 10px 12px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #8e8a82; font-weight: 600; border-bottom: 1px solid #2a2926;">Fragrance</th>
                          <th align="center" style="padding: 10px 8px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #8e8a82; font-weight: 600; border-bottom: 1px solid #2a2926;">Qty</th>
                          <th align="right" style="padding: 10px 8px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #8e8a82; font-weight: 600; border-bottom: 1px solid #2a2926;">Price</th>
                          <th align="right" style="padding: 10px 12px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #8e8a82; font-weight: 600; border-bottom: 1px solid #2a2926;">Total</th>
                        </tr>
                      </thead>
                      <tbody>${buildItemsTableHtml(items)}</tbody>
                    </table>
                  </td>
                </tr>`
              : ""
          }

          <tr>
            <td style="padding: 0 30px 24px 30px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-top: 1px solid rgba(255, 255, 255, 0.08); padding-top: 14px;">
                <tr>
                  <td style="padding: 5px 0; font-size: 13px; color: #8e8a82;">Subtotal</td>
                  <td align="right" style="padding: 5px 0; font-size: 13px; color: #f4efe6;">${subtotalFormatted}</td>
                </tr>
                ${
                  discountFormatted
                    ? `<tr><td style="padding: 5px 0; font-size: 13px; color: #8e8a82;">Offer Discount</td><td align="right" style="padding: 5px 0; font-size: 13px; color: #c6a15b; font-weight: 600;">${discountFormatted}</td></tr>`
                    : ""
                }
                <tr>
                  <td style="padding: 5px 0; font-size: 13px; color: #8e8a82;">Standard Insured Shipping</td>
                  <td align="right" style="padding: 5px 0; font-size: 13px; color: ${shippingFeeNum === 0 ? "#c6a15b" : "#f4efe6"}; font-weight: ${shippingFeeNum === 0 ? "600" : "400"};">${shippingFormatted}</td>
                </tr>
                <tr>
                  <td style="padding: 12px 0 0 0; font-size: 15px; font-weight: 600; color: #f4efe6; border-top: 1px solid rgba(198, 161, 91, 0.25);">Total Amount</td>
                  <td align="right" style="padding: 12px 0 0 0; font-size: 20px; font-weight: 600; color: #c6a15b; font-family: Georgia, serif; border-top: 1px solid rgba(198, 161, 91, 0.25);">${totalFormatted}</td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding: 0 30px 24px 30px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td style="width: 48%; vertical-align: top; background-color: #171715; border-radius: 8px; padding: 14px; border: 1px solid rgba(255, 255, 255, 0.05);">
                    <div style="font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #c6a15b; font-weight: 600; margin-bottom: 8px;">Payment Details</div>
                    <div style="font-size: 12px; color: #f4efe6; margin-bottom: 4px;"><strong>Method:</strong> ${escapeHtml(paymentInfo.paymentMethodLabel)}</div>
                    <div style="font-size: 12px; color: #a39e93;"><strong>Status:</strong> <span style="color: ${paymentStatusColor}; font-weight: 600;">${escapeHtml(paymentInfo.customerStatusLabel)}</span></div>
                    ${
                      order.refund_status && order.refund_status !== "None"
                        ? `<div style="font-size: 12px; color: #c6a15b; margin-top: 6px;"><strong>Refund:</strong> ${escapeHtml(order.refund_status)}${Number(order.refunded_amount) > 0 ? ` (${formatPrice(order.refunded_amount)})` : ""}</div>`
                        : ""
                    }
                  </td>
                  <td style="width: 4%;"></td>
                  <td style="width: 48%; vertical-align: top; background-color: #171715; border-radius: 8px; padding: 14px; border: 1px solid rgba(255, 255, 255, 0.05);">
                    <div style="font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #c6a15b; font-weight: 600; margin-bottom: 8px;">Delivery Address</div>
                    <div style="font-size: 12px; font-weight: 600; color: #f4efe6; margin-bottom: 4px;">${escapeHtml(order.customer_name || "")}</div>
                    <div style="font-size: 12px; color: #a39e93; line-height: 1.5;">${formattedAddress}<br />Phone: ${escapeHtml(order.customer_phone || "")}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding: 4px 30px 26px 30px; text-align: center;">
              <a href="${escapeHtml(targetCtaUrl)}" style="display: inline-block; padding: 12px 26px; background-color: #c6a15b; color: #11110f; text-decoration: none; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.15em; border-radius: 6px;">
                ${escapeHtml(ctaText)}
              </a>
              ${footerNoteHtml ? `<p style="margin: 14px 0 0 0; font-size: 12px; color: #8e8a82; line-height: 1.5;">${footerNoteHtml}</p>` : ""}
            </td>
          </tr>

          <tr>
            <td style="background-color: #0e0e0c; padding: 22px 30px; text-align: center; border-top: 1px solid rgba(255, 255, 255, 0.06);">
              <p style="margin: 0 0 6px 0; font-size: 12px; color: #c6a15b;">Questions? Reply to this email or write to ${escapeHtml(SUPPORT_EMAIL)}</p>
              <p style="margin: 0; font-size: 11px; color: #5c5852;">© ${new Date().getFullYear()} The Decant Bar · <a href="${escapeHtml(frontendUrl)}" style="color: #8e8a82; text-decoration: underline;">${escapeHtml(frontendUrl)}</a></p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();
}

export function generateCustomerOrderEmailHtml({ order, items }) {
  const paymentInfo = classifyOrderPayment(order);
  const introHtml = paymentInfo.isOnlinePaid
    ? "Thank you for your purchase! Your order has been placed and your payment is confirmed. Our team is reviewing and preparing your fragrance decants."
    : paymentInfo.isCod
    ? "Thank you for your Cash on Delivery order! Your order has been placed and is awaiting confirmation."
    : "Thank you for your order! Your order has been received and is awaiting confirmation.";

  return renderLuxuryOrderEmail({
    badgeText: paymentInfo.isOnlinePaid ? "Order Placed & Paid" : "Order Placed",
    headline: "Your Order Has Been Placed",
    greetingName: order.customer_name,
    introHtml,
    order,
    items,
    ctaText: "View Order & Tracking",
    footerNoteHtml: "Estimated delivery within 3–5 business days once dispatched.",
  });
}

export function generateCustomerOrderEmailText({ order, items }) {
  const customerName = order.customer_name || "Valued Customer";
  const orderNumber = order.order_number || "";
  const orderDate = formatOrderDate(order.created_at);
  const paymentInfo = classifyOrderPayment(order);
  const itemsList = (items || [])
    .map(
      (item) => {
        const isDiscoverySet = item.item_type === "discovery_set" || item.variant_type === "discovery_set";
        const qty = parseInt(item.quantity, 10) || 1;
        const lineTotal = (Number(item.price) || 0) * qty;
        if (isDiscoverySet) {
          const ds = getDiscoverySetSummary(item);
          const listStr = ds.entries.length > 0 ? `\n   ${ds.entries.join("\n   ")}` : "";
          const volStr = ds.totalVolText ? `\n   Total volume: ${ds.totalVolText}` : "";
          return `- ${item.product_name || item.name} (Discovery Set) x ${qty} = ₹${lineTotal}${listStr}${volStr}`;
        }
        return `- ${item.product_name || item.name} (${formatVariantLabel(item.size_ml, item.variant_type)}) x ${qty} = ₹${lineTotal}`;
      }
    )
    .join("\n");

  const shippingText =
    Number(order.shipping_fee) === 0 ? "FREE" : `₹${order.shipping_fee}`;
  const discountNum = Math.max(
    0,
    (Number(order.subtotal) || 0) +
      (Number(order.shipping_fee) || 0) -
      (Number(order.total_amount) || 0)
  );
  const discountLine = discountNum > 0 ? `\nOffer Discount: -₹${discountNum}` : "";

  return `
THE DECANT BAR
==================================================
ORDER PLACED: ${orderNumber}
Placed on: ${orderDate}

Dear ${customerName},

Thank you for your order with The Decant Bar! Your order has been received and is awaiting processing.

ORDER SUMMARY:
${itemsList}

Subtotal: ₹${order.subtotal}${discountLine}
Shipping: ${shippingText}
Total: ₹${order.total_amount}

PAYMENT DETAILS:
Method: ${paymentInfo.paymentMethodLabel}
Status: ${paymentInfo.customerStatusLabel}

SHIPPING ADDRESS:
${customerName}
${order.shipping_address}
${order.city}, ${order.state} - ${order.pincode}
Phone: ${order.customer_phone}

Track your order anytime: ${getFrontendUrl()}/account
Support: ${SUPPORT_EMAIL}
`.trim();
}

export function generateOwnerOrderAlertHtml({ order, items }) {
  const frontendUrl = getFrontendUrl();
  const customerName = escapeHtml(order.customer_name || "");
  const orderNumber = escapeHtml(order.order_number || "");
  const orderDate = formatOrderDate(order.created_at);
  const formattedAddress = [
    order.shipping_address,
    order.city,
    order.state ? `${order.state} - ${order.pincode}` : order.pincode,
  ]
    .filter(Boolean)
    .map(escapeHtml)
    .join(", ");

  const paymentInfo = classifyOrderPayment(order);
  const itemsRows = (items || [])
    .map((item) => {
      const name = escapeHtml(item.product_name || item.name || "");
      const isDiscoverySet = item.item_type === "discovery_set" || item.variant_type === "discovery_set";
      let nameHtml = name;
      let variantText;
      if (isDiscoverySet) {
        const ds = getDiscoverySetSummary(item);
        const linesHtml = ds.entries.map((e) => `<div style="color:#a39e93;font-size:11px;margin-top:2px;">${escapeHtml(e)}</div>`).join("");
        nameHtml = `<div>${name}</div>${linesHtml}`;
        variantText = `Discovery Set${ds.totalVolText ? ` (${escapeHtml(ds.totalVolText)})` : ` (${escapeHtml(String(ds.count))} pcs)`}`;
      } else {
        variantText = escapeHtml(formatVariantLabel(item.size_ml || 5, item.variant_type));
      }
      const qty = parseInt(item.quantity, 10) || 1;
      const total = formatPrice((Number(item.price) || 0) * qty);
      return `
        <tr style="border-bottom: 1px solid rgba(255,255,255,0.08);">
          <td style="padding: 10px 8px; color: #f4efe6;">${nameHtml}</td>
          <td style="padding: 10px 8px; color: #c6a15b; text-align: center;">${variantText}</td>
          <td style="padding: 10px 8px; color: #f4efe6; text-align: center;">${qty}</td>
          <td style="padding: 10px 8px; color: #f4efe6; text-align: right;">${total}</td>
        </tr>
      `;
    })
    .join("");

  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, Arial, sans-serif; background: #0e0e0c; color: #f4efe6; padding: 24px; border-radius: 8px; border: 1px solid rgba(198,161,91,0.35); max-width: 600px; margin: 0 auto;">
      <h2 style="color: #c6a15b; margin-top: 0; font-size: 20px;">${escapeHtml(paymentInfo.adminHeading)}</h2>
      <p style="color: #a39e93; font-size: 13px; margin-bottom: 18px;">A new order has been placed on The Decant Bar:</p>
      <div style="background: #171715; border-left: 4px solid #c6a15b; padding: 14px 18px; margin: 16px 0; border-radius: 0 6px 6px 0;">
        <p style="margin: 4px 0;"><strong>Order Number:</strong> <span style="color: #c6a15b; font-family: monospace; font-size: 15px;">${orderNumber}</span></p>
        <p style="margin: 4px 0;"><strong>Date:</strong> ${orderDate}</p>
        <p style="margin: 4px 0;"><strong>Customer Name:</strong> ${customerName}</p>
        <p style="margin: 4px 0;"><strong>Customer Email:</strong> <a href="mailto:${escapeHtml(order.customer_email)}" style="color: #c6a15b;">${escapeHtml(order.customer_email)}</a></p>
        <p style="margin: 4px 0;"><strong>Customer Phone:</strong> <a href="tel:${escapeHtml(order.customer_phone)}" style="color: #c6a15b;">${escapeHtml(order.customer_phone)}</a></p>
        <p style="margin: 4px 0;"><strong>Shipping Address:</strong> ${formattedAddress}</p>
        <p style="margin: 4px 0;"><strong>Payment Method:</strong> ${escapeHtml(paymentInfo.paymentMethodLabel)}</p>
        <p style="margin: 4px 0;"><strong>Payment Status:</strong> ${escapeHtml(paymentInfo.paymentStatusLabel)}</p>
        <p style="margin: 4px 0;"><strong>Total Amount:</strong> <span style="color: #d4af37; font-weight: bold; font-size: 16px;">${formatPrice(order.total_amount)}</span></p>
        ${order.order_notes ? `<p style="margin: 4px 0;"><strong>Order Notes:</strong> ${escapeHtml(order.order_notes)}</p>` : ""}
      </div>
      <h4 style="color: #c6a15b; margin-bottom: 8px; text-transform: uppercase; font-size: 12px; letter-spacing: 0.1em;">Ordered Items:</h4>
      <table style="width: 100%; border-collapse: collapse; font-size: 13px; background: #131311; border-radius: 6px;">
        <thead>
          <tr style="border-bottom: 2px solid #c6a15b; color: #8e8a82; text-align: left;">
            <th style="padding: 8px;">Fragrance</th>
            <th style="padding: 8px; text-align: center;">Size</th>
            <th style="padding: 8px; text-align: center;">Qty</th>
            <th style="padding: 8px; text-align: right;">Total</th>
          </tr>
        </thead>
        <tbody>${itemsRows}</tbody>
      </table>
      <div style="margin-top: 20px; text-align: center;">
        <a href="${escapeHtml(frontendUrl)}/admin/orders" style="display: inline-block; padding: 10px 22px; background-color: #c6a15b; color: #11110f; text-decoration: none; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.12em; border-radius: 6px;">
          Open Admin Orders Dashboard
        </a>
      </div>
    </div>
  `.trim();
}

/**
 * Build subject, HTML, and text for any order lifecycle notification.
 */
export function buildOrderLifecycleEmail({ order, items, eventType, extra = {} }) {
  const frontendUrl = getFrontendUrl();
  const paymentInfo = classifyOrderPayment(order);
  const trackingUrl = getCourierTrackingUrl(order.courier_name, order.tracking_number);
  const trackingBox = `
    <div style="background: #171715; border-left: 4px solid #c6a15b; padding: 14px 18px; border-radius: 0 8px 8px 0; font-size: 13px; line-height: 1.7;">
      <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.12em; color: #c6a15b; font-weight: 600; margin-bottom: 6px;">Shipment Details</div>
      <div><strong>Courier Partner:</strong> ${escapeHtml(order.courier_name || "Assigned Courier")}</div>
      <div><strong>AWB / Tracking Number:</strong> <span style="color: #c6a15b; font-family: monospace; font-weight: 600;">${escapeHtml(order.tracking_number || "Updating shortly")}</span></div>
      ${order.shipped_at ? `<div><strong>Shipped On:</strong> ${formatOrderDate(order.shipped_at)}</div>` : ""}
      ${trackingUrl ? `<div style="margin-top: 8px;"><a href="${escapeHtml(trackingUrl)}" style="color: #c6a15b; text-decoration: underline;">Track Shipment with ${escapeHtml(order.courier_name)}</a></div>` : ""}
    </div>
  `;

  switch (eventType) {
    case "payment_received": {
      const subject = "Payment Received Successfully – The Decant Bar";
      const html = renderLuxuryOrderEmail({
        badgeText: "Payment Verified",
        headline: "Payment Received Successfully",
        greetingName: order.customer_name,
        introHtml: `We have verified your payment of <strong style="color:#c6a15b;">${formatPrice(order.total_amount)}</strong> via <strong>${escapeHtml(paymentInfo.paymentMethodLabel)}</strong>.`,
        highlightBoxHtml: order.cashfree_payment_id
          ? `<div style="background:#171715;border-left:4px solid #4ade80;padding:12px 16px;border-radius:0 8px 8px 0;font-size:12px;"><strong>Transaction Reference:</strong> <span style="font-family:monospace;color:#f4efe6;">${escapeHtml(order.cashfree_payment_id)}</span></div>`
          : "",
        order,
        items,
      });
      const text = `Payment Received Successfully for order ${order.order_number} (${formatPrice(order.total_amount)}) via ${paymentInfo.paymentMethodLabel}.`;
      return { subject, html, text };
    }

    case "Confirmed": {
      const subject = "Your Order Has Been Confirmed – The Decant Bar";
      const html = renderLuxuryOrderEmail({
        badgeText: "Order Confirmed",
        headline: "Your Order Has Been Confirmed",
        greetingName: order.customer_name,
        introHtml: "Your order has been accepted by our concierge team and is now queued for sterile hand-pouring and packaging.",
        order,
        items,
        footerNoteHtml: "You will receive another update as soon as packaging begins.",
      });
      const text = `Your order ${order.order_number} has been confirmed and is being prepared. Total: ${formatPrice(order.total_amount)} (${paymentInfo.customerStatusLabel}).`;
      return { subject, html, text };
    }

    case "In Packaging": {
      const subject = "Your Order Is Being Prepared – The Decant Bar";
      const html = renderLuxuryOrderEmail({
        badgeText: "In Packaging",
        headline: "Your Order Is Being Prepared",
        greetingName: order.customer_name,
        introHtml: "Our team is currently hand-pouring, sealing, and bubble-wrapping your fragrance decants for safe dispatch.",
        order,
        items,
        footerNoteHtml: "We will share your courier partner and AWB tracking number once dispatched.",
      });
      const text = `Your order ${order.order_number} is now In Packaging and being prepared for dispatch.`;
      return { subject, html, text };
    }

    case "Shipped": {
      const subject = "Your Order Has Been Shipped – The Decant Bar";
      const html = renderLuxuryOrderEmail({
        badgeText: "Dispatched",
        headline: "Your Order Has Been Shipped",
        greetingName: order.customer_name,
        introHtml: "Great news! Your handcrafted decants have been handed over to our courier partner and are on their way.",
        highlightBoxHtml: trackingBox,
        order,
        items,
        ctaText: trackingUrl ? "Track Your Shipment" : "View Order Details",
        ctaUrl: trackingUrl || `${frontendUrl}/account`,
        footerNoteHtml: "Allow your decants 24 hours to settle after transit before sampling for optimal fragrance notes.",
      });
      const text = `Your order ${order.order_number} has been shipped via ${order.courier_name || "our courier"}. Tracking AWB: ${order.tracking_number || "N/A"}.${trackingUrl ? ` Track: ${trackingUrl}` : ""}`;
      return { subject, html, text };
    }

    case "Out for Delivery": {
      const subject = "Your Order Is Out for Delivery – The Decant Bar";
      const html = renderLuxuryOrderEmail({
        badgeText: "Out for Delivery",
        headline: "Your Order Is Out for Delivery",
        greetingName: order.customer_name,
        introHtml: "Your fragrance decant parcel is out for delivery and is expected to arrive soon.",
        highlightBoxHtml: trackingBox,
        order,
        items,
        ctaText: trackingUrl ? "Track Live Delivery" : "View Order Details",
        ctaUrl: trackingUrl || `${frontendUrl}/account`,
      });
      const text = `Your order ${order.order_number} is Out for Delivery via ${order.courier_name || "our courier"} (AWB: ${order.tracking_number || "N/A"}).`;
      return { subject, html, text };
    }

    case "Delivered": {
      const subject = "Your Order Has Been Delivered – The Decant Bar";
      const firstProductId = items?.[0]?.product_id;
      const reviewUrl = firstProductId
        ? `${frontendUrl}/product/${firstProductId}`
        : `${frontendUrl}/reviews`;
      const html = renderLuxuryOrderEmail({
        badgeText: "Delivered",
        headline: "Your Order Has Been Delivered",
        greetingName: order.customer_name,
        introHtml: "Your order has been delivered! Thank you for choosing The Decant Bar. We hope you love exploring your new fragrances.",
        order,
        items,
        ctaText: "Share a Product Review",
        ctaUrl: reviewUrl,
        footerNoteHtml: "We would love to hear your thoughts—tap above to leave a review on the website.",
      });
      const text = `Your order ${order.order_number} has been delivered! Thank you for shopping with The Decant Bar. Share your review at ${reviewUrl}`;
      return { subject, html, text };
    }

    case "Cancelled": {
      const subject = "Your Order Has Been Cancelled – The Decant Bar";
      const reason = extra.cancellationReason || order.cancellation_reason || "";
      const refundText = paymentInfo.isOnlinePaid
        ? order.refund_status && order.refund_status !== "None"
          ? `Refund Status: ${order.refund_status}${Number(order.refunded_amount) > 0 ? ` (${formatPrice(order.refunded_amount)})` : ""}.`
          : "Our team will review your paid order and update your refund status once initiated through the payment gateway."
        : "No online payment was captured for this order.";

      const cancelBox = `
        <div style="background: #1a1514; border-left: 4px solid #d49a6a; padding: 14px 18px; border-radius: 0 8px 8px 0; font-size: 13px; line-height: 1.65;">
          <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.12em; color: #d49a6a; font-weight: 600; margin-bottom: 6px;">Cancellation & Refund Summary</div>
          ${reason ? `<div><strong>Reason:</strong> ${escapeHtml(reason)}</div>` : ""}
          <div><strong>Original Payment Method:</strong> ${escapeHtml(paymentInfo.paymentMethodLabel)}</div>
          <div><strong>Payment Status:</strong> ${escapeHtml(paymentInfo.customerStatusLabel)}</div>
          <div style="margin-top: 4px; color: #f4efe6;">${escapeHtml(refundText)}</div>
        </div>
      `;
      const html = renderLuxuryOrderEmail({
        badgeText: "Order Cancelled",
        headline: "Your Order Has Been Cancelled",
        greetingName: order.customer_name,
        introHtml: "This email confirms that your order has been cancelled.",
        highlightBoxHtml: cancelBox,
        order,
        items,
      });
      const text = `Your order ${order.order_number} has been cancelled.${reason ? ` Reason: ${reason}.` : ""} ${refundText}`;
      return { subject, html, text };
    }

    case "refund_update": {
      const subject = "Refund Update for Your Order – The Decant Bar";
      const refundBox = `
        <div style="background: #171715; border-left: 4px solid #c6a15b; padding: 14px 18px; border-radius: 0 8px 8px 0; font-size: 13px; line-height: 1.65;">
          <div><strong>Refund Status:</strong> <span style="color: #c6a15b; font-weight: 600;">${escapeHtml(order.refund_status || "Refund Processing")}</span></div>
          ${Number(order.refunded_amount) > 0 ? `<div><strong>Refund Amount:</strong> ${formatPrice(order.refunded_amount)}</div>` : ""}
        </div>
      `;
      const html = renderLuxuryOrderEmail({
        badgeText: "Refund Update",
        headline: "Refund Status Updated",
        greetingName: order.customer_name,
        introHtml: "Here is the latest verified update on your refund from our payment gateway.",
        highlightBoxHtml: refundBox,
        order,
        items,
      });
      const text = `Refund update for order ${order.order_number}: ${order.refund_status || "Refund Processing"}.`;
      return { subject, html, text };
    }

    case "order_placed":
    default: {
      const subject = "Your Order Has Been Placed Successfully – The Decant Bar";
      const html = generateCustomerOrderEmailHtml({ order, items });
      const text = generateCustomerOrderEmailText({ order, items });
      return { subject, html, text };
    }
  }
}

async function logEmailAttempt({
  db,
  orderId,
  eventKey,
  notificationType,
  recipient,
  subject,
  status,
  providerMessageId = null,
  errorMessage = null,
}) {
  try {
    await db.query(
      `INSERT INTO order_email_logs (order_id, event_key, notification_type, recipient, subject, status, provider_message_id, error_message, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
       ON CONFLICT (order_id, event_key) DO UPDATE
       SET status = EXCLUDED.status,
           provider_message_id = COALESCE(EXCLUDED.provider_message_id, order_email_logs.provider_message_id),
           error_message = EXCLUDED.error_message,
           updated_at = NOW()`,
      [
        Number(orderId),
        eventKey,
        notificationType,
        recipient,
        subject,
        status,
        providerMessageId,
        errorMessage,
      ]
    );
  } catch (err) {
    console.warn("[OrderEmail] Failed to persist email log:", err.message);
  }
}

async function wasEmailAlreadySent(db, orderId, eventKey) {
  try {
    const res = await db.query(
      `SELECT id, status FROM order_email_logs WHERE order_id = $1 AND event_key = $2 LIMIT 1`,
      [Number(orderId), eventKey]
    );
    return res.rows[0]?.status === "sent";
  } catch {
    return false;
  }
}

/**
 * Send an idempotent lifecycle email for an order and log delivery status.
 * Never throws or rolls back database transactions if the email provider fails.
 */
export async function sendOrderLifecycleEmail(orderId, eventType, options = {}) {
  const {
    forceResend = false,
    client = null,
    extra = {},
    eventKey = `customer:${eventType}`,
  } = options;
  const db = client || pool;

  try {
    const orderRes = await db.query(`SELECT * FROM orders WHERE id = $1`, [orderId]);
    if (orderRes.rows.length === 0) {
      return { success: false, error: "Order not found." };
    }
    const order = orderRes.rows[0];

    if (!forceResend && (await wasEmailAlreadySent(db, order.id, eventKey))) {
      return { success: true, alreadySent: true, orderNumber: order.order_number };
    }

    if (!isValidEmail(order.customer_email)) {
      return {
        success: false,
        error: `Invalid customer email address: "${order.customer_email}".`,
      };
    }

    const itemsRes = await db.query(
      `SELECT * FROM order_items WHERE order_id = $1 ORDER BY id ASC`,
      [orderId]
    );
    const items = itemsRes.rows;

    const { subject, html, text } = buildOrderLifecycleEmail({
      order,
      items,
      eventType,
      extra,
    });

    try {
      const result = await sendEmail({
        to: order.customer_email,
        replyTo: SUPPORT_EMAIL,
        subject,
        html,
        text,
      });

      await logEmailAttempt({
        db,
        orderId: order.id,
        eventKey,
        notificationType: eventType,
        recipient: order.customer_email,
        subject,
        status: "sent",
        providerMessageId: result?.id || null,
      });

      return {
        success: true,
        alreadySent: false,
        orderNumber: order.order_number,
        messageId: result?.id,
      };
    } catch (sendErr) {
      await logEmailAttempt({
        db,
        orderId: order.id,
        eventKey,
        notificationType: eventType,
        recipient: order.customer_email,
        subject,
        status: "failed",
        errorMessage: sendErr.message,
      });
      console.warn(`[OrderEmail] Failed (${eventType}) for ${order.order_number}:`, sendErr.message);
      return { success: false, error: sendErr.message, orderNumber: order.order_number };
    }
  } catch (err) {
    console.error(`[OrderEmail] Unexpected error (${eventType}) for ${orderId}:`, err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Sends initial order confirmation email to the customer and alert email to store owner.
 */
export async function sendOrderConfirmationEmail(orderId, options = {}) {
  const { forceResend = false, client = null } = options;
  const db = client || pool;

  try {
    const orderRes = await db.query(`SELECT * FROM orders WHERE id = $1`, [orderId]);
    if (orderRes.rows.length === 0) {
      return { success: false, error: "Order not found." };
    }

    const order = orderRes.rows[0];
    if (["Awaiting payment", "Stock review"].includes(order.order_status)) {
      return { success: false, error: "This order is not ready for confirmation." };
    }

    if (order.confirmation_email_sent && !forceResend) {
      return {
        success: true,
        alreadySent: true,
        orderNumber: order.order_number,
      };
    }

    if (!isValidEmail(order.customer_email)) {
      console.warn(
        `[OrderEmail] Order ${order.order_number} has invalid customer email: "${order.customer_email}". Skipping customer email.`
      );
      return {
        success: false,
        error: `Invalid customer email address: "${order.customer_email}".`,
      };
    }

    const itemsRes = await db.query(
      `SELECT * FROM order_items WHERE order_id = $1 ORDER BY id ASC`,
      [orderId]
    );
    const items = itemsRes.rows;
    const ownerEmail = getPrimaryAdminEmail();
    const paymentInfo = classifyOrderPayment(order);

    const customerHtml = generateCustomerOrderEmailHtml({ order, items });
    const customerText = generateCustomerOrderEmailText({ order, items });
    const customerSubject = "Your Order Has Been Placed Successfully – The Decant Bar";

    let customerEmailResult = null;
    try {
      customerEmailResult = await sendEmail({
        to: order.customer_email,
        replyTo: SUPPORT_EMAIL,
        subject: customerSubject,
        html: customerHtml,
        text: customerText,
      });

      await logEmailAttempt({
        db,
        orderId: order.id,
        eventKey: "customer:order_placed",
        notificationType: "order_placed",
        recipient: order.customer_email,
        subject: customerSubject,
        status: "sent",
        providerMessageId: customerEmailResult?.id || null,
      });

      await db.query(
        `UPDATE orders
         SET confirmation_email_sent = true,
             confirmation_email_sent_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [order.id]
      );
    } catch (custErr) {
      await logEmailAttempt({
        db,
        orderId: order.id,
        eventKey: "customer:order_placed",
        notificationType: "order_placed",
        recipient: order.customer_email,
        subject: customerSubject,
        status: "failed",
        errorMessage: custErr.message,
      });
      console.error(
        `[OrderEmail] Failed customer confirmation for ${order.order_number}:`,
        custErr.message
      );
    }

    if (ownerEmail) {
      const ownerSubject = `The Decant Bar - ${paymentInfo.adminSubjectPrefix}: ${order.order_number} - ${formatPrice(order.total_amount)} (${order.customer_name})`;
      try {
        const ownerHtml = generateOwnerOrderAlertHtml({ order, items });
        const ownerRes = await sendEmail({
          to: ownerEmail,
          replyTo: order.customer_email,
          subject: ownerSubject,
          html: ownerHtml,
          text: `${paymentInfo.adminSubjectPrefix} (${order.order_number}) from ${order.customer_name} for ${formatPrice(order.total_amount)}. Payment: ${paymentInfo.paymentMethodLabel} (${paymentInfo.paymentStatusLabel}). Shipping to: ${order.shipping_address}, ${order.city}, ${order.state} - ${order.pincode}.`,
        });
        await logEmailAttempt({
          db,
          orderId: order.id,
          eventKey: "admin:new_order",
          notificationType: "admin_new_order",
          recipient: ownerEmail,
          subject: ownerSubject,
          status: "sent",
          providerMessageId: ownerRes?.id || null,
        });
      } catch (ownerErr) {
        await logEmailAttempt({
          db,
          orderId: order.id,
          eventKey: "admin:new_order",
          notificationType: "admin_new_order",
          recipient: ownerEmail,
          subject: ownerSubject,
          status: "failed",
          errorMessage: ownerErr.message,
        });
        console.warn(
          `[OrderEmail] Warning: Failed owner alert for ${order.order_number}:`,
          ownerErr.message
        );
      }
    }

    return {
      success: !!customerEmailResult,
      alreadySent: false,
      orderNumber: order.order_number,
      messageId: customerEmailResult?.id,
    };
  } catch (err) {
    console.error(`[OrderEmail] Unexpected error processing order ${orderId}:`, err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Retry a failed (or any) logged email notification for an order.
 */
export async function retryOrderEmailLog(orderId, logId) {
  const res = await pool.query(
    `SELECT * FROM order_email_logs WHERE id = $1 AND order_id = $2`,
    [Number(logId), Number(orderId)]
  );
  if (!res.rows.length) {
    return { success: false, error: "Email log entry not found." };
  }
  const log = res.rows[0];
  if (log.notification_type === "order_placed" || log.notification_type === "admin_new_order") {
    return sendOrderConfirmationEmail(orderId, { forceResend: true });
  }
  return sendOrderLifecycleEmail(orderId, log.notification_type, {
    forceResend: true,
    eventKey: log.event_key,
  });
}
