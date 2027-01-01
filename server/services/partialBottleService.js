import pool from "../config/db.js";
import { uploadPerfumeImage } from "./supabaseStorage.js";

let schemaPromise = null;

/**
 * Ensures partial_bottles table and order_items.partial_bottle_id exist idempotently.
 */
export async function ensurePartialBottlesSchema(db = pool) {
  if (db === pool && schemaPromise) {
    return schemaPromise;
  }

  const run = async () => {
    await db.query(`
      CREATE TABLE IF NOT EXISTS partial_bottles (
        id SERIAL PRIMARY KEY,
        product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
        name VARCHAR(180) NOT NULL,
        brand VARCHAR(120) DEFAULT '',
        category VARCHAR(80) DEFAULT '',
        remaining_ml NUMERIC(8, 2) NOT NULL,
        total_ml NUMERIC(8, 2) NOT NULL DEFAULT 100,
        price NUMERIC(10, 2) NOT NULL,
        original_price NUMERIC(10, 2),
        stock INTEGER NOT NULL DEFAULT 1,
        box_included BOOLEAN NOT NULL DEFAULT false,
        batch_code VARCHAR(80) DEFAULT '',
        description TEXT DEFAULT '',
        image_url TEXT NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
      ALTER TABLE partial_bottles
        ADD COLUMN IF NOT EXISTS product_id INTEGER REFERENCES products(id) ON DELETE SET NULL;
      CREATE INDEX IF NOT EXISTS idx_partial_bottles_active ON partial_bottles(is_active, stock);
      ALTER TABLE order_items ADD COLUMN IF NOT EXISTS partial_bottle_id INTEGER;
    `);
  };

  if (db === pool) {
    schemaPromise = run().catch((err) => {
      schemaPromise = null;
      throw err;
    });
    return schemaPromise;
  }

  return run();
}

async function resolvePartialImage(rawImage, name) {
  if (rawImage === undefined) return undefined;
  const clean = String(rawImage || "").trim();
  if (!clean) return "";

  if (clean.startsWith("data:image/")) {
    const match = clean.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (!match) {
      throw new Error("Invalid uploaded image format.");
    }
    const ext = match[1].toLowerCase();
    if (!["jpeg", "jpg", "png", "webp", "avif"].includes(ext)) {
      throw new Error("Unsupported image type. Use JPG, PNG, WebP, or AVIF.");
    }
    const buffer = Buffer.from(match[2], "base64");
    if (buffer.length > 10 * 1024 * 1024) {
      throw new Error("Image must be 10 MB or smaller.");
    }
    const slug = String(name || "partial")
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "_")
      .slice(0, 28);
    const uploaded = await uploadPerfumeImage({
      buffer,
      filename: `partial_${slug}`,
      mimeType: `image/${ext === "jpg" ? "jpeg" : ext}`,
    });
    return uploaded.imageUrl;
  }

  return clean;
}

function formatPartialRow(row) {
  const linkedId = row.product_id ?? row.catalog_product_id ?? null;
  const catalogProduct = row.catalog_product_id
    ? {
        id: Number(row.catalog_product_id),
        description: row.catalog_description || "",
        gender: row.catalog_gender || null,
        weather: row.catalog_weather || null,
        type: row.catalog_type || null,
        top_notes: row.catalog_top_notes || null,
        middle_notes: row.catalog_middle_notes || null,
        base_notes: row.catalog_base_notes || null,
        accords: row.catalog_accords || null,
        vibe: row.catalog_vibe || null,
        longevity: row.catalog_longevity || null,
        projection: row.catalog_projection || null,
        when_to_wear: row.catalog_when_to_wear || null,
        full_bottle_price:
          row.catalog_full_bottle_price != null ? Number(row.catalog_full_bottle_price) : null,
      }
    : null;

  return {
    id: row.id,
    productId: linkedId != null ? Number(linkedId) : null,
    name: row.name,
    brand: row.brand || "",
    category: row.category || "",
    remainingMl: Number(row.remaining_ml),
    totalMl: Number(row.total_ml),
    price: Number(row.price),
    originalPrice: row.original_price != null ? Number(row.original_price) : null,
    stock: Number(row.stock ?? 0),
    boxIncluded: Boolean(row.box_included),
    batchCode: row.batch_code || "",
    description: row.description || "",
    imageUrl: row.image_url,
    image_url: row.image_url,
    isActive: Boolean(row.is_active),
    catalogProduct,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function sanitizePartialInput(input = {}, existing = null) {
  const name = String(input.name ?? existing?.name ?? "").trim();
  if (!name || name.length < 2) {
    throw new Error("Perfume name is required (minimum 2 characters).");
  }

  let productId = existing?.product_id ?? null;
  if (input.productId !== undefined || input.product_id !== undefined) {
    const rawPid = input.productId ?? input.product_id;
    if (rawPid === "" || rawPid === null) {
      productId = null;
    } else {
      const parsedPid = Number(rawPid);
      if (!Number.isInteger(parsedPid) || parsedPid <= 0) {
        throw new Error("Invalid linked catalog perfume ID.");
      }
      productId = parsedPid;
    }
  }

  const brand = String(input.brand ?? existing?.brand ?? "").trim().slice(0, 120);
  const category = String(input.category ?? existing?.category ?? "").trim().slice(0, 80);

  const remainingMl = Number(input.remainingMl ?? input.remaining_ml ?? existing?.remaining_ml);
  const totalMl = Number(input.totalMl ?? input.total_ml ?? existing?.total_ml ?? 100);
  if (!Number.isFinite(remainingMl) || remainingMl <= 0) {
    throw new Error("Remaining ml must be greater than 0.");
  }
  if (!Number.isFinite(totalMl) || totalMl <= 0 || totalMl < remainingMl) {
    throw new Error("Full bottle size (total ml) must be greater than or equal to remaining ml.");
  }

  const price = Number(input.price ?? existing?.price);
  if (!Number.isFinite(price) || price <= 0) {
    throw new Error("Selling price must be greater than ₹0.");
  }

  const rawOriginal = input.originalPrice ?? input.original_price;
  let originalPrice = null;
  if (rawOriginal !== "" && rawOriginal !== null && rawOriginal !== undefined) {
    const parsed = Number(rawOriginal);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      throw new Error("Original price must be a positive number.");
    }
    originalPrice = Math.round(parsed * 100) / 100;
  } else if (rawOriginal === undefined && existing?.original_price != null) {
    originalPrice = Number(existing.original_price);
  }

  const rawStock = input.stock ?? existing?.stock ?? 1;
  const stock = Math.max(0, Math.floor(Number(rawStock)));
  if (!Number.isFinite(stock)) {
    throw new Error("Stock must be a valid non-negative integer.");
  }

  const boxIncluded =
    input.boxIncluded !== undefined
      ? Boolean(input.boxIncluded)
      : input.box_included !== undefined
      ? Boolean(input.box_included)
      : Boolean(existing?.box_included);

  const batchCode = String(input.batchCode ?? input.batch_code ?? existing?.batch_code ?? "")
    .trim()
    .slice(0, 80);
  const description = String(input.description ?? existing?.description ?? "")
    .trim()
    .slice(0, 600);

  const isActive =
    input.isActive !== undefined
      ? Boolean(input.isActive)
      : input.is_active !== undefined
      ? Boolean(input.is_active)
      : existing
      ? Boolean(existing.is_active)
      : true;

  return {
    productId,
    name: name.slice(0, 180),
    brand,
    category,
    remainingMl: Math.round(remainingMl * 100) / 100,
    totalMl: Math.round(totalMl * 100) / 100,
    price: Math.round(price * 100) / 100,
    originalPrice,
    stock,
    boxIncluded,
    batchCode,
    description,
    isActive,
  };
}

const PARTIAL_WITH_CATALOG_SELECT = `
  SELECT
    pb.*,
    p.id AS catalog_product_id,
    p.description AS catalog_description,
    p.gender AS catalog_gender,
    p.weather AS catalog_weather,
    p.type AS catalog_type,
    p.top_notes AS catalog_top_notes,
    p.middle_notes AS catalog_middle_notes,
    p.base_notes AS catalog_base_notes,
    p.accords AS catalog_accords,
    p.vibe AS catalog_vibe,
    p.longevity AS catalog_longevity,
    p.projection AS catalog_projection,
    p.when_to_wear AS catalog_when_to_wear,
    p.full_bottle_price AS catalog_full_bottle_price
  FROM partial_bottles pb
  LEFT JOIN products p
    ON p.id = COALESCE(
      pb.product_id,
      (
        SELECT p2.id
        FROM products p2
        WHERE LOWER(TRIM(p2.name)) = LOWER(TRIM(pb.name))
          AND COALESCE(p2.is_archived, false) = false
        ORDER BY p2.id ASC
        LIMIT 1
      )
    )
`;

export async function listPublicPartialBottles(db = pool) {
  await ensurePartialBottlesSchema(db);
  const res = await db.query(
    `${PARTIAL_WITH_CATALOG_SELECT}
     WHERE pb.is_active = true
     ORDER BY (pb.stock > 0) DESC, pb.created_at DESC, pb.id DESC`
  );
  return res.rows.map(formatPartialRow);
}

export async function getPublicPartialBottleById(id, db = pool) {
  await ensurePartialBottlesSchema(db);
  const res = await db.query(
    `${PARTIAL_WITH_CATALOG_SELECT}
     WHERE pb.id = $1 AND pb.is_active = true
     LIMIT 1`,
    [id]
  );
  if (res.rows.length === 0) return null;
  return formatPartialRow(res.rows[0]);
}

export async function listAdminPartialBottles(db = pool) {
  await ensurePartialBottlesSchema(db);
  const res = await db.query(
    `${PARTIAL_WITH_CATALOG_SELECT}
     ORDER BY pb.is_active DESC, (pb.stock > 0) DESC, pb.created_at DESC, pb.id DESC`
  );
  return res.rows.map(formatPartialRow);
}

export async function createPartialBottle(input, db = pool) {
  await ensurePartialBottlesSchema(db);
  const clean = sanitizePartialInput(input);
  const imageUrl = await resolvePartialImage(input.imageUrl ?? input.image_url, clean.name);
  if (!imageUrl) {
    throw new Error("Please upload or provide an image for the partial bottle.");
  }

  const res = await db.query(
    `INSERT INTO partial_bottles (
       product_id, name, brand, category, remaining_ml, total_ml, price, original_price,
       stock, box_included, batch_code, description, image_url, is_active
     )
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     RETURNING id`,
    [
      clean.productId,
      clean.name,
      clean.brand,
      clean.category,
      clean.remainingMl,
      clean.totalMl,
      clean.price,
      clean.originalPrice,
      clean.stock,
      clean.boxIncluded,
      clean.batchCode,
      clean.description,
      imageUrl,
      clean.isActive,
    ]
  );
  const created = await db.query(
    `${PARTIAL_WITH_CATALOG_SELECT} WHERE pb.id = $1`,
    [res.rows[0].id]
  );
  return formatPartialRow(created.rows[0]);
}

export async function updatePartialBottle(id, input, db = pool) {
  await ensurePartialBottlesSchema(db);
  const existingRes = await db.query("SELECT * FROM partial_bottles WHERE id = $1", [id]);
  if (existingRes.rows.length === 0) {
    throw new Error("Partial bottle not found.");
  }
  const existing = existingRes.rows[0];
  const clean = sanitizePartialInput(input, existing);
  const nextImage = await resolvePartialImage(input.imageUrl ?? input.image_url, clean.name);
  const finalImageUrl = nextImage === undefined ? existing.image_url : nextImage;
  if (!finalImageUrl) {
    throw new Error("Image URL cannot be empty.");
  }

  await db.query(
    `UPDATE partial_bottles
     SET product_id = $1,
         name = $2,
         brand = $3,
         category = $4,
         remaining_ml = $5,
         total_ml = $6,
         price = $7,
         original_price = $8,
         stock = $9,
         box_included = $10,
         batch_code = $11,
         description = $12,
         image_url = $13,
         is_active = $14,
         updated_at = NOW()
     WHERE id = $15`,
    [
      clean.productId,
      clean.name,
      clean.brand,
      clean.category,
      clean.remainingMl,
      clean.totalMl,
      clean.price,
      clean.originalPrice,
      clean.stock,
      clean.boxIncluded,
      clean.batchCode,
      clean.description,
      finalImageUrl,
      clean.isActive,
      id,
    ]
  );
  const updated = await db.query(
    `${PARTIAL_WITH_CATALOG_SELECT} WHERE pb.id = $1`,
    [id]
  );
  return formatPartialRow(updated.rows[0]);
}

export async function deletePartialBottle(id, db = pool) {
  await ensurePartialBottlesSchema(db);
  const res = await db.query("DELETE FROM partial_bottles WHERE id = $1 RETURNING id", [id]);
  if (res.rowCount === 0) {
    throw new Error("Partial bottle not found.");
  }
  return true;
}

/**
 * Computes available stock for a partial bottle excluding active 15-minute checkout holds.
 */
export async function availablePartialBottleStock(client, partialBottleId, excludedOrderId = null) {
  const { rows } = await client.query(
    "SELECT stock FROM partial_bottles WHERE id = $1 FOR UPDATE",
    [partialBottleId]
  );
  if (rows.length === 0) return 0;
  const held = await client.query(
    `SELECT COALESCE(SUM(i.quantity), 0) AS units
     FROM order_items i
     JOIN orders o ON o.id = i.order_id
     WHERE i.partial_bottle_id = $1
       AND o.order_status = 'Awaiting payment'
       AND o.payment_hold_until > clock_timestamp()
       AND o.id IS DISTINCT FROM $2`,
    [partialBottleId, excludedOrderId]
  );
  return Number(rows[0].stock) - Number(held.rows[0].units);
}

/**
 * Strict server-side validation for a Partial Bottle cart line item.
 */
export async function validatePartialBottleCartItem(client, item) {
  await ensurePartialBottlesSchema(client);
  const id = Number(item.partialBottleId || item.id);
  const qty = Number(item.quantity);
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error("Invalid partial bottle ID.");
  }
  if (!Number.isSafeInteger(qty) || qty <= 0) {
    throw new Error(`Invalid quantity for "${item.name || "Partial bottle"}".`);
  }

  const res = await client.query(
    `SELECT * FROM partial_bottles WHERE id = $1 AND is_active = true`,
    [id]
  );
  const pb = res.rows[0];
  if (!pb) {
    throw new Error(`"${item.name || "This partial bottle"}" is no longer available.`);
  }

  const avail = await availablePartialBottleStock(client, id, null);
  if (avail < qty) {
    throw new Error(
      avail <= 0
        ? `Sorry, "${pb.name} (${Number(pb.remaining_ml)}ml/${Number(pb.total_ml)}ml)" just sold out.`
        : `Only ${avail} available for "${pb.name}".`
    );
  }

  const unitPrice = Number(pb.price);
  if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
    throw new Error(`Invalid price on partial bottle "${pb.name}".`);
  }

  const rem = Number(pb.remaining_ml);
  const tot = Number(pb.total_ml);
  return {
    itemType: "partial_bottle",
    partialBottleId: pb.id,
    productId: null,
    variantId: null,
    name: `${pb.name} (${rem}ml / ${tot}ml Partial)`,
    size_ml: rem,
    remainingMl: rem,
    totalMl: tot,
    variant_type: "partial_bottle",
    price: unitPrice,
    quantity: qty,
    image_url: pb.image_url,
    lineTotal: (Math.round(unitPrice * 100) * qty) / 100,
  };
}
