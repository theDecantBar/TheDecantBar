import pool from "../config/db.js";
import { sendEmail } from "./emailService.js";
import { formatVariantLabel } from "../utils/variantUtils.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

let schemaReadyPromise = null;

export function isValidNotificationEmail(value) {
  if (!value || typeof value !== "string") return false;
  const trimmed = value.trim().toLowerCase();
  if (trimmed.length === 0 || trimmed.length > 120) return false;
  return EMAIL_REGEX.test(trimmed);
}

export function normalizeNotificationEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getStorefrontBaseUrl() {
  const configured = (process.env.FRONTEND_URL || process.env.CLIENT_URL || "").trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, "");
  }
  return "https://thedecantbar.com";
}

function resolveProductImageUrl(imageUrl, baseUrl) {
  if (!imageUrl || typeof imageUrl !== "string") return null;
  const trimmed = imageUrl.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("/")) return `${baseUrl}${trimmed}`;
  return null;
}

/**
 * Idempotently ensures stock_notifications has all variant-specific tracking columns
 * and indexes required to prevent duplicate active subscriptions.
 */
export async function ensureStockNotificationsSchema() {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS stock_notifications (
          id SERIAL PRIMARY KEY,
          product_id INTEGER,
          variant_id INTEGER,
          product_name VARCHAR(160),
          size_ml NUMERIC(6,2),
          variant_type VARCHAR(32) DEFAULT 'sample',
          contact_info VARCHAR(120) NOT NULL,
          status VARCHAR(24) NOT NULL DEFAULT 'Pending',
          created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
          sent_at TIMESTAMPTZ,
          last_error TEXT,
          attempts INTEGER NOT NULL DEFAULT 0
        )
      `);

      await pool.query(`
        ALTER TABLE stock_notifications
          ALTER COLUMN size_ml TYPE NUMERIC(6,2) USING size_ml::numeric(6,2)
      `);
      await pool.query(`
        ALTER TABLE stock_notifications
          ADD COLUMN IF NOT EXISTS variant_type VARCHAR(32) DEFAULT 'sample',
          ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS last_error TEXT,
          ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_stock_notifications_variant_status
          ON stock_notifications (variant_id, status)
      `);
      await pool.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS uniq_stock_notifications_pending
          ON stock_notifications (LOWER(contact_info), product_id, variant_id)
          WHERE status = 'Pending' AND product_id IS NOT NULL AND variant_id IS NOT NULL
      `);
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

export function buildSubscriptionConfirmationEmail({
  productId,
  productName,
  sizeMl,
  variantType,
  email,
  imageUrl,
}) {
  const baseUrl = getStorefrontBaseUrl();
  const variantLabel = formatVariantLabel(sizeMl, variantType);
  const safeName = escapeHtml(productName);
  const safeVariant = escapeHtml(variantLabel);
  const safeEmail = escapeHtml(email);
  const productUrl = `${baseUrl}/product/${productId}`;
  const resolvedImage = resolveProductImageUrl(imageUrl, baseUrl);
  const subject = "You're on the alert list – The Decant Bar";

  const imageBlock = resolvedImage
    ? `<div style="text-align:center;margin:20px 0;">
         <img src="${escapeHtml(resolvedImage)}" alt="${safeName}" style="max-width:200px;width:100%;height:auto;border-radius:12px;border:1px solid rgba(198,161,91,0.28);background:#171715;" />
       </div>`
    : "";

  const html = `
    <div style="background:#11110f;color:#f4efe6;padding:28px 20px;font-family:Arial,Helvetica,sans-serif;">
      <div style="max-width:560px;margin:0 auto;background:#151512;border:1px solid rgba(198,161,91,0.32);border-radius:14px;overflow:hidden;">
        <div style="padding:26px 28px;border-bottom:1px solid rgba(255,255,255,0.08);text-align:center;">
          <p style="margin:0;font-size:11px;letter-spacing:0.28em;text-transform:uppercase;color:#c6a15b;">The Decant Bar</p>
          <h1 style="margin:12px 0 0;font-size:24px;font-weight:600;color:#f4efe6;">You&rsquo;re on the Alert List</h1>
        </div>
        <div style="padding:26px 28px;">
          <p style="margin:0 0 14px;font-size:14px;line-height:1.65;color:#d6d0c4;">
            We&rsquo;ve registered your back-in-stock alert for the exact fragrance size below:
          </p>
          <div style="background:#1b1a16;border:1px solid rgba(198,161,91,0.3);border-radius:10px;padding:14px 16px;text-align:center;">
            <p style="margin:0;font-size:17px;font-weight:600;color:#f4efe6;">${safeName}</p>
            <p style="margin:6px 0 0;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:#c6a15b;">${safeVariant}</p>
            <p style="margin:10px 0 0;font-size:12px;color:#9f998e;">Alert email: <strong style="color:#f4efe6;">${safeEmail}</strong></p>
          </div>
          ${imageBlock}
          <p style="margin:16px 0 22px;font-size:13px;line-height:1.6;color:#9f998e;text-align:center;">
            As soon as <strong style="color:#e6d5b2;">${safeName} (${safeVariant})</strong> is restocked, we&rsquo;ll send you a one-time email notification.
          </p>
          <div style="text-align:center;">
            <a href="${escapeHtml(productUrl)}" style="display:inline-block;background:#c6a15b;color:#11110f;text-decoration:none;font-size:12px;font-weight:700;letter-spacing:0.18em;text-transform:uppercase;padding:13px 26px;border-radius:10px;">
              View Product
            </a>
          </div>
        </div>
        <div style="padding:16px 28px;border-top:1px solid rgba(255,255,255,0.08);text-align:center;">
          <p style="margin:0;font-size:11px;color:#7f7a70;">
            This confirms your restock alert subscription at The Decant Bar.
          </p>
        </div>
      </div>
    </div>
  `;

  const text = [
    "THE DECANT BAR — YOU'RE ON THE ALERT LIST",
    "",
    `We've registered your back-in-stock alert for ${productName} (${variantLabel}).`,
    `Alert email: ${email}`,
    "",
    `You will receive a one-time email notification as soon as this exact size is back in stock.`,
    "",
    `View Product: ${productUrl}`,
  ].join("\n");

  return { subject, html, text, variantLabel, productUrl };
}

/**
 * Send immediate confirmation email after a back-in-stock subscription is saved.
 * Distinguishes DB persistence from provider acceptance; never throws out.
 */
export async function sendSubscriptionConfirmationEmail(
  { productId, productName, sizeMl, variantType, email, imageUrl },
  { emailSender = sendEmail } = {}
) {
  const recipient = normalizeNotificationEmail(email);
  const payload = buildSubscriptionConfirmationEmail({
    productId,
    productName,
    sizeMl,
    variantType,
    email: recipient,
    imageUrl,
  });

  console.info("[RestockNotify] Initiating subscription confirmation email", {
    productId,
    variant: payload.variantLabel,
  });

  try {
    const providerResponse = await emailSender({
      to: recipient,
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
    });
    const messageId = providerResponse?.id || null;
    console.info("[RestockNotify] Subscription confirmation email accepted by provider", {
      productId,
      variant: payload.variantLabel,
      messageId,
    });
    return { accepted: true, messageId };
  } catch (err) {
    console.error("[RestockNotify] Subscription confirmation email failed", {
      productId,
      variant: payload.variantLabel,
      statusCode: err?.statusCode || null,
      error: err?.message || String(err),
    });
    return {
      accepted: false,
      messageId: null,
      error: err?.message || "Email provider rejected the confirmation email.",
    };
  }
}

export function buildBackInStockEmail({
  productId,
  productName,
  sizeMl,
  variantType,
  imageUrl,
}) {
  const baseUrl = getStorefrontBaseUrl();
  const variantLabel = formatVariantLabel(sizeMl, variantType);
  const safeName = escapeHtml(productName);
  const safeVariant = escapeHtml(variantLabel);
  const productUrl = `${baseUrl}/product/${productId}`;
  const resolvedImage = resolveProductImageUrl(imageUrl, baseUrl);
  const subject = `Your fragrance is back – ${productName} ${variantLabel}`;

  const imageBlock = resolvedImage
    ? `<div style="text-align:center;margin:20px 0;">
         <img src="${escapeHtml(resolvedImage)}" alt="${safeName}" style="max-width:220px;width:100%;height:auto;border-radius:12px;border:1px solid rgba(198,161,91,0.28);background:#171715;" />
       </div>`
    : "";

  const html = `
    <div style="background:#11110f;color:#f4efe6;padding:28px 20px;font-family:Arial,Helvetica,sans-serif;">
      <div style="max-width:560px;margin:0 auto;background:#151512;border:1px solid rgba(198,161,91,0.32);border-radius:14px;overflow:hidden;">
        <div style="padding:26px 28px;border-bottom:1px solid rgba(255,255,255,0.08);text-align:center;">
          <p style="margin:0;font-size:11px;letter-spacing:0.28em;text-transform:uppercase;color:#c6a15b;">The Decant Bar</p>
          <h1 style="margin:12px 0 0;font-size:24px;font-weight:600;color:#f4efe6;">It&rsquo;s Back in Stock</h1>
        </div>
        <div style="padding:26px 28px;">
          <p style="margin:0 0 14px;font-size:14px;line-height:1.65;color:#d6d0c4;">
            Good news — the exact size you requested is available again:
          </p>
          <div style="background:#1b1a16;border:1px solid rgba(198,161,91,0.3);border-radius:10px;padding:14px 16px;text-align:center;">
            <p style="margin:0;font-size:17px;font-weight:600;color:#f4efe6;">${safeName}</p>
            <p style="margin:6px 0 0;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:#c6a15b;">${safeVariant}</p>
          </div>
          ${imageBlock}
          <p style="margin:16px 0 22px;font-size:13px;line-height:1.6;color:#9f998e;text-align:center;">
            Small-batch decants move quickly. Grab yours while it&rsquo;s in stock.
          </p>
          <div style="text-align:center;">
            <a href="${escapeHtml(productUrl)}" style="display:inline-block;background:#c6a15b;color:#11110f;text-decoration:none;font-size:12px;font-weight:700;letter-spacing:0.18em;text-transform:uppercase;padding:13px 26px;border-radius:10px;">
              View Product
            </a>
          </div>
        </div>
        <div style="padding:16px 28px;border-top:1px solid rgba(255,255,255,0.08);text-align:center;">
          <p style="margin:0;font-size:11px;color:#7f7a70;">
            You received this one-time alert because you asked to be notified when ${safeName} (${safeVariant}) returned to stock at The Decant Bar.
          </p>
        </div>
      </div>
    </div>
  `;

  const text = [
    "THE DECANT BAR — BACK IN STOCK",
    "",
    `Good news! ${productName} (${variantLabel}) is back in stock.`,
    "",
    `View Product: ${productUrl}`,
    "",
    "You received this one-time alert because you requested a restock notification for this exact size.",
  ].join("\n");

  return { subject, html, text, variantLabel, productUrl };
}

/**
 * Send one-time back-in-stock emails for variants whose stock transitioned from <= 0 to > 0.
 * Uses an atomic status claim ('Sending') so concurrent restock updates never send duplicate emails.
 * Never throws out to callers so email issues cannot break inventory updates.
 */
export async function notifyBackInStockForVariants(
  transitions,
  { emailSender = sendEmail } = {}
) {
  const summary = {
    checked: 0,
    sent: 0,
    failed: 0,
    skippedInvalidEmail: 0,
  };

  if (!Array.isArray(transitions) || transitions.length === 0) {
    return summary;
  }

  const eligible = transitions.filter(
    (t) =>
      Number.isInteger(Number(t?.variantId)) &&
      Number(t.variantId) > 0 &&
      Number(t?.previousStock ?? 0) <= 0 &&
      Number(t?.newStock ?? 0) > 0
  );

  if (eligible.length === 0) {
    return summary;
  }

  try {
    await ensureStockNotificationsSchema();
  } catch (err) {
    console.error("[RestockNotify] Schema check failed:", err.message);
    return summary;
  }

  for (const item of eligible) {
    const variantId = Number(item.variantId);
    try {
      // Load authoritative product & variant info
      const metaRes = await pool.query(
        `SELECT pv.id AS variant_id, pv.product_id, pv.size_ml, pv.variant_type, pv.stock,
                p.name AS product_name, p.image_url
         FROM product_variants pv
         JOIN products p ON p.id = pv.product_id
         WHERE pv.id = $1`,
        [variantId]
      );
      if (metaRes.rows.length === 0) continue;
      const meta = metaRes.rows[0];
      if (Number(meta.stock ?? 0) <= 0) continue;

      // Atomically claim all Pending/Failed rows for this exact variant
      const claimRes = await pool.query(
        `UPDATE stock_notifications
         SET status = 'Sending'
         WHERE variant_id = $1
           AND status IN ('Pending', 'Failed')
         RETURNING id, contact_info`,
        [variantId]
      );

      if (claimRes.rows.length === 0) continue;

      console.info("[RestockNotify] Variant restocked; processing subscribers", {
        variantId,
        productId: meta.product_id,
        productName: meta.product_name,
        subscriberCount: claimRes.rows.length,
      });

      const emailPayload = buildBackInStockEmail({
        productId: meta.product_id,
        productName: meta.product_name,
        sizeMl: meta.size_ml,
        variantType: meta.variant_type,
        imageUrl: meta.image_url,
      });

      for (const row of claimRes.rows) {
        summary.checked += 1;
        const recipient = normalizeNotificationEmail(row.contact_info);

        if (!isValidNotificationEmail(recipient)) {
          summary.skippedInvalidEmail += 1;
          await pool.query(
            `UPDATE stock_notifications
             SET status = 'Skipped',
                 last_error = 'Invalid or non-email contact info'
             WHERE id = $1`,
            [row.id]
          );
          console.warn("[RestockNotify] Skipped non-email subscriber", {
            notificationId: row.id,
            variantId,
          });
          continue;
        }

        try {
          console.info("[RestockNotify] Sending back-in-stock email", {
            notificationId: row.id,
            variantId,
          });
          const providerResponse = await emailSender({
            to: recipient,
            subject: emailPayload.subject,
            html: emailPayload.html,
            text: emailPayload.text,
          });
          await pool.query(
            `UPDATE stock_notifications
             SET status = 'Sent',
                 sent_at = NOW(),
                 last_error = NULL,
                 attempts = attempts + 1
             WHERE id = $1`,
            [row.id]
          );
          summary.sent += 1;
          console.info("[RestockNotify] Back-in-stock email accepted by provider", {
            notificationId: row.id,
            variantId,
            messageId: providerResponse?.id || null,
          });
        } catch (sendErr) {
          summary.failed += 1;
          await pool.query(
            `UPDATE stock_notifications
             SET status = 'Failed',
                 last_error = $2,
                 attempts = attempts + 1
             WHERE id = $1`,
            [row.id, String(sendErr?.message || "Email delivery failed").slice(0, 500)]
          );
          console.warn("[RestockNotify] Back-in-stock email delivery failed", {
            notificationId: row.id,
            variantId,
            statusCode: sendErr?.statusCode || null,
            error: sendErr?.message || String(sendErr),
          });
        }
      }
    } catch (variantErr) {
      console.error(
        `[RestockNotify] Error processing variant ${variantId}:`,
        variantErr?.message
      );
    }
  }

  return summary;
}
