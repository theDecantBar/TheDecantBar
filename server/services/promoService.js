import pool from "../config/db.js";

let schemaReadyPromise = null;

/**
 * Ensures promo_codes table and orders.promo_code columns exist idempotently.
 */
export async function ensurePromoSchema(db = pool) {
  if (db === pool && schemaReadyPromise) {
    return schemaReadyPromise;
  }

  const run = async () => {
    await db.query(`
      CREATE TABLE IF NOT EXISTS promo_codes (
        id SERIAL PRIMARY KEY,
        code VARCHAR(40) UNIQUE NOT NULL,
        description TEXT DEFAULT '',
        discount_type VARCHAR(20) NOT NULL DEFAULT 'percent',
        discount_value INTEGER NOT NULL DEFAULT 5,
        max_discount_amount INTEGER,
        min_subtotal INTEGER NOT NULL DEFAULT 0,
        usage_limit INTEGER,
        used_count INTEGER NOT NULL DEFAULT 0,
        per_user_limit INTEGER,
        allow_stacking BOOLEAN NOT NULL DEFAULT true,
        is_active BOOLEAN NOT NULL DEFAULT true,
        expires_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_promo_codes_code ON promo_codes(UPPER(code));
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS promo_code VARCHAR(40);
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS promo_discount_amount NUMERIC(10, 2) NOT NULL DEFAULT 0;
    `);
  };

  if (db === pool) {
    schemaReadyPromise = run().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
    return schemaReadyPromise;
  }

  return run();
}

export function normalizePromoCode(raw) {
  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
}

function sanitizePromoInput(input = {}, existing = null) {
  const code = normalizePromoCode(input.code ?? existing?.code);
  if (!code || code.length < 2 || code.length > 40 || !/^[A-Z0-9_-]+$/.test(code)) {
    throw new Error("Promo code must be 2–40 characters using letters, numbers, '-' or '_'.");
  }

  const discountType = String(input.discountType ?? input.discount_type ?? existing?.discount_type ?? "percent")
    .trim()
    .toLowerCase();
  if (!["percent", "flat"].includes(discountType)) {
    throw new Error("Discount type must be 'percent' or 'flat'.");
  }

  const rawValue = Number(input.discountValue ?? input.discount_value ?? existing?.discount_value);
  if (!Number.isFinite(rawValue) || rawValue <= 0) {
    throw new Error("Discount value must be greater than 0.");
  }
  const discountValue =
    discountType === "percent"
      ? Math.min(80, Math.max(1, Math.round(rawValue)))
      : Math.min(50000, Math.max(1, Math.round(rawValue)));

  const rawMaxCap = input.maxDiscountAmount ?? input.max_discount_amount;
  let maxDiscountAmount = null;
  if (rawMaxCap !== "" && rawMaxCap !== null && rawMaxCap !== undefined) {
    const parsed = Number(rawMaxCap);
    if (!Number.isFinite(parsed) || parsed < 1) {
      throw new Error("Max discount cap must be a positive amount.");
    }
    maxDiscountAmount = Math.min(50000, Math.round(parsed));
  } else if (rawMaxCap === undefined && existing?.max_discount_amount != null) {
    maxDiscountAmount = Number(existing.max_discount_amount);
  }

  const rawMin = input.minSubtotal ?? input.min_subtotal ?? existing?.min_subtotal ?? 0;
  const minSubtotal = Math.max(0, Math.min(100000, Math.round(Number(rawMin) || 0)));

  const rawUsageLimit = input.usageLimit ?? input.usage_limit;
  let usageLimit = null;
  if (rawUsageLimit !== "" && rawUsageLimit !== null && rawUsageLimit !== undefined) {
    const parsed = Number(rawUsageLimit);
    if (!Number.isInteger(parsed) || parsed < 1) {
      throw new Error("Usage limit must be at least 1 (or leave blank for unlimited).");
    }
    usageLimit = parsed;
  } else if (rawUsageLimit === undefined && existing?.usage_limit != null) {
    usageLimit = Number(existing.usage_limit);
  }

  const rawPerUser = input.perUserLimit ?? input.per_user_limit;
  let perUserLimit = null;
  if (rawPerUser !== "" && rawPerUser !== null && rawPerUser !== undefined) {
    const parsed = Number(rawPerUser);
    if (!Number.isInteger(parsed) || parsed < 1) {
      throw new Error("Per-customer limit must be at least 1 (or leave blank for unlimited).");
    }
    perUserLimit = parsed;
  } else if (rawPerUser === undefined && existing?.per_user_limit != null) {
    perUserLimit = Number(existing.per_user_limit);
  }

  let expiresAt = null;
  const rawExpires = input.expiresAt ?? input.expires_at;
  if (rawExpires !== "" && rawExpires !== null && rawExpires !== undefined) {
    const d = new Date(rawExpires);
    if (Number.isNaN(d.getTime())) {
      throw new Error("Invalid expiry date.");
    }
    expiresAt = d.toISOString();
  } else if (rawExpires === undefined && existing?.expires_at) {
    expiresAt = existing.expires_at;
  }

  const allowStacking =
    input.allowStacking !== undefined
      ? Boolean(input.allowStacking)
      : input.allow_stacking !== undefined
      ? Boolean(input.allow_stacking)
      : existing
      ? Boolean(existing.allow_stacking)
      : true;

  const isActive =
    input.isActive !== undefined
      ? Boolean(input.isActive)
      : input.is_active !== undefined
      ? Boolean(input.is_active)
      : existing
      ? Boolean(existing.is_active)
      : true;

  const description = String(input.description ?? existing?.description ?? "").trim().slice(0, 240);

  return {
    code,
    description,
    discountType,
    discountValue,
    maxDiscountAmount,
    minSubtotal,
    usageLimit,
    perUserLimit,
    allowStacking,
    isActive,
    expiresAt,
  };
}

function formatPromoRow(row) {
  return {
    id: row.id,
    code: row.code,
    description: row.description || "",
    discountType: row.discount_type,
    discountValue: Number(row.discount_value),
    maxDiscountAmount: row.max_discount_amount != null ? Number(row.max_discount_amount) : null,
    minSubtotal: Number(row.min_subtotal || 0),
    usageLimit: row.usage_limit != null ? Number(row.usage_limit) : null,
    usedCount: Number(row.used_count || 0),
    perUserLimit: row.per_user_limit != null ? Number(row.per_user_limit) : null,
    allowStacking: Boolean(row.allow_stacking),
    isActive: Boolean(row.is_active),
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listPromoCodes(db = pool) {
  await ensurePromoSchema(db);
  const res = await db.query(
    `SELECT * FROM promo_codes ORDER BY is_active DESC, created_at DESC, id DESC`
  );
  return res.rows.map(formatPromoRow);
}

export async function createPromoCode(input, db = pool) {
  await ensurePromoSchema(db);
  const clean = sanitizePromoInput(input);
  try {
    const res = await db.query(
      `INSERT INTO promo_codes (
         code, description, discount_type, discount_value, max_discount_amount,
         min_subtotal, usage_limit, per_user_limit, allow_stacking, is_active, expires_at
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING *`,
      [
        clean.code,
        clean.description,
        clean.discountType,
        clean.discountValue,
        clean.maxDiscountAmount,
        clean.minSubtotal,
        clean.usageLimit,
        clean.perUserLimit,
        clean.allowStacking,
        clean.isActive,
        clean.expiresAt,
      ]
    );
    return formatPromoRow(res.rows[0]);
  } catch (err) {
    if (err.code === "23505") {
      throw new Error(`Promo code "${clean.code}" already exists.`);
    }
    throw err;
  }
}

export async function updatePromoCode(id, input, db = pool) {
  await ensurePromoSchema(db);
  const existingRes = await db.query("SELECT * FROM promo_codes WHERE id = $1", [id]);
  if (existingRes.rows.length === 0) {
    throw new Error("Promo code not found.");
  }
  const clean = sanitizePromoInput(input, existingRes.rows[0]);
  try {
    const res = await db.query(
      `UPDATE promo_codes
       SET code = $1,
           description = $2,
           discount_type = $3,
           discount_value = $4,
           max_discount_amount = $5,
           min_subtotal = $6,
           usage_limit = $7,
           per_user_limit = $8,
           allow_stacking = $9,
           is_active = $10,
           expires_at = $11,
           updated_at = NOW()
       WHERE id = $12
       RETURNING *`,
      [
        clean.code,
        clean.description,
        clean.discountType,
        clean.discountValue,
        clean.maxDiscountAmount,
        clean.minSubtotal,
        clean.usageLimit,
        clean.perUserLimit,
        clean.allowStacking,
        clean.isActive,
        clean.expiresAt,
        id,
      ]
    );
    return formatPromoRow(res.rows[0]);
  } catch (err) {
    if (err.code === "23505") {
      throw new Error(`Promo code "${clean.code}" already exists.`);
    }
    throw err;
  }
}

export async function deletePromoCode(id, db = pool) {
  await ensurePromoSchema(db);
  const res = await db.query("DELETE FROM promo_codes WHERE id = $1 RETURNING id", [id]);
  if (res.rowCount === 0) {
    throw new Error("Promo code not found.");
  }
  return true;
}

/**
 * Validates a promo code against cart subtotal, expiry, global usage, per-user limits,
 * and computes exact discount amounts. Optionally locks the promo row inside a checkout transaction.
 */
export async function evaluatePromoCode(
  db,
  {
    code,
    subtotal,
    autoDiscount = 0,
    userId = null,
    customerEmail = null,
    lockForUpdate = false,
  }
) {
  await ensurePromoSchema(db);
  const normalized = normalizePromoCode(code);
  if (!normalized) {
    throw new Error("Please enter a promo code.");
  }

  const lockSql = lockForUpdate ? " FOR UPDATE" : "";
  const promoRes = await db.query(
    `SELECT * FROM promo_codes WHERE UPPER(code) = $1 LIMIT 1${lockSql}`,
    [normalized]
  );
  const promo = promoRes.rows[0];
  if (!promo) {
    throw new Error(`Invalid promo code "${normalized}".`);
  }
  if (!promo.is_active) {
    throw new Error(`Promo code "${promo.code}" is no longer active.`);
  }
  if (promo.expires_at && new Date(promo.expires_at).getTime() <= Date.now()) {
    throw new Error(`Promo code "${promo.code}" has expired.`);
  }
  if (promo.usage_limit != null && Number(promo.used_count) >= Number(promo.usage_limit)) {
    throw new Error(`Promo code "${promo.code}" has reached its usage limit.`);
  }

  const numericSubtotal = Math.max(0, Number(subtotal) || 0);
  const minSubtotal = Number(promo.min_subtotal || 0);
  if (numericSubtotal < minSubtotal) {
    throw new Error(
      `Add ₹${Math.ceil(minSubtotal - numericSubtotal)} more (minimum order ₹${minSubtotal}) to use "${promo.code}".`
    );
  }

  if (promo.per_user_limit != null && (userId || customerEmail)) {
    const cleanEmail = String(customerEmail || "").trim().toLowerCase();
    const userCountRes = await db.query(
      `SELECT COUNT(*)::int AS cnt
       FROM orders
       WHERE UPPER(COALESCE(promo_code, '')) = $1
         AND (
           payment_status = 'Paid'
           OR (order_status = 'Awaiting payment' AND payment_hold_until > clock_timestamp())
         )
         AND (
           ($2::integer IS NOT NULL AND user_id = $2)
           OR ($3 <> '' AND LOWER(customer_email) = $3)
         )`,
      [promo.code.toUpperCase(), userId || null, cleanEmail]
    );
    if ((userCountRes.rows[0]?.cnt || 0) >= Number(promo.per_user_limit)) {
      throw new Error(`You have already used promo code "${promo.code}" the maximum allowed times.`);
    }
  }

  const allowStacking = Boolean(promo.allow_stacking);
  let effectiveAutoDiscount = Math.max(0, Number(autoDiscount) || 0);

  let rawPromoDiscount =
    promo.discount_type === "percent"
      ? Math.round(numericSubtotal * (Number(promo.discount_value) / 100))
      : Number(promo.discount_value);

  if (promo.discount_type === "percent" && promo.max_discount_amount != null) {
    rawPromoDiscount = Math.min(rawPromoDiscount, Number(promo.max_discount_amount));
  }

  if (!allowStacking) {
    effectiveAutoDiscount = 0;
  }

  const maxAllowed = Math.max(0, numericSubtotal - effectiveAutoDiscount);
  const promoDiscount = Math.max(0, Math.min(rawPromoDiscount, maxAllowed));

  const label =
    promo.discount_type === "percent"
      ? `${promo.code} (${promo.discount_value}% OFF)`
      : `${promo.code} (₹${promo.discount_value} OFF)`;

  return {
    code: promo.code,
    discountType: promo.discount_type,
    discountValue: Number(promo.discount_value),
    maxDiscountAmount: promo.max_discount_amount != null ? Number(promo.max_discount_amount) : null,
    minSubtotal,
    allowStacking,
    autoDiscount: effectiveAutoDiscount,
    promoDiscount,
    totalDiscount: effectiveAutoDiscount + promoDiscount,
    label,
  };
}

export async function incrementPromoUsage(client, code) {
  const normalized = normalizePromoCode(code);
  if (!normalized) return;
  await client.query(
    `UPDATE promo_codes
     SET used_count = used_count + 1,
         updated_at = NOW()
     WHERE UPPER(code) = $1`,
    [normalized]
  );
}

