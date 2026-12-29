import pool from "../config/db.js";
import { uploadPerfumeImage } from "../services/supabaseStorage.js";
import {
  getDiscoverySetsStatus,
  setDiscoverySetsStatus,
} from "../services/discoverySetsStatusService.js";

const VALID_SELECTION_TYPES = new Set(["fixed", "choose_any", "all", "multiple"]);

export function slugify(input) {
  return String(input || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function formatMl(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return String(val ?? "");
  return Number.isInteger(num) ? `${num}ml` : `${parseFloat(num.toFixed(2))}ml`;
}

function normalizeAllowedQuantities(raw, selectionType) {
  if (selectionType === "all") return ["all"];
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    if (String(item).toLowerCase() === "all") {
      if (!seen.has("all")) {
        seen.add("all");
        out.push("all");
      }
    } else {
      const n = Number(item);
      if (Number.isInteger(n) && n > 0 && !seen.has(String(n))) {
        seen.add(String(n));
        out.push(n);
      }
    }
  }
  return out;
}

function normalizePricingConfig(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const cleaned = {};
  for (const [k, v] of Object.entries(raw)) {
    const key = String(k).trim().toLowerCase();
    if (key !== "all" && (!/^\d+$/.test(key) || Number(key) <= 0)) continue;
    if (v === "" || v === null || v === undefined) continue;
    const price = Number(v);
    if (Number.isFinite(price) && price > 0) {
      cleaned[key] = Math.round(price * 100) / 100;
    }
  }
  return cleaned;
}

function computeStartingPrice(pricingConfig, pricingMatrix = [], options = [], sizes = [], { onlyActive = false } = {}) {
  const activeOptionIds = new Set(options.filter((o) => !onlyActive || o.is_active).map((o) => o.id));
  const activeSizeIds = new Set(sizes.filter((s) => !onlyActive || s.is_active).map((s) => s.id));
  const matrixPrices = (pricingMatrix || [])
    .filter((row) => (!onlyActive || row.is_active) && activeOptionIds.has(row.option_id) && activeSizeIds.has(row.size_id))
    .map((row) => Number(row.price))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (matrixPrices.length > 0) return Math.min(...matrixPrices);

  if (!pricingConfig || typeof pricingConfig !== "object") return null;
  const legacyPrices = Object.values(pricingConfig)
    .map((v) => Number(v))
    .filter((n) => Number.isFinite(n) && n > 0);
  return legacyPrices.length > 0 ? Math.min(...legacyPrices) : null;
}

async function fetchSetsWithProducts(db, { onlyActive = false, slug = null, id = null } = {}) {
  const conditions = [];
  const params = [];

  if (onlyActive) conditions.push("ds.is_active = true");
  if (slug !== null) {
    params.push(slug);
    conditions.push(`ds.slug = $${params.length}`);
  }
  if (id !== null) {
    params.push(id);
    conditions.push(`ds.id = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const setsRes = await db.query(
    `SELECT ds.* FROM discovery_sets ds ${whereClause} ORDER BY ds.display_order ASC, ds.id ASC`,
    params
  );

  if (setsRes.rows.length === 0) return [];

  const setIds = setsRes.rows.map((s) => s.id);

  const [productsRes, sizesRes, optionsRes, pricingRes] = await Promise.all([
    db.query(
      `SELECT
         dsp.discovery_set_id,
         dsp.display_order,
         p.id,
         p.name,
         p.brand,
         p.image_url,
         p.category,
         p.gender,
         p.type,
         p.is_archived,
         COALESCE(
           (SELECT json_agg(
             json_build_object(
               'id', pv.id,
               'size_ml', pv.size_ml,
               'variant_type', COALESCE(pv.variant_type, 'sample'),
               'price', pv.price,
               'stock', pv.stock,
               'active', pv.active
             ) ORDER BY pv.size_ml
           ) FROM product_variants pv WHERE pv.product_id = p.id),
           '[]'::json
         ) AS variants
       FROM discovery_set_products dsp
       JOIN products p ON p.id = dsp.product_id
       WHERE dsp.discovery_set_id = ANY($1::int[])
         ${onlyActive ? "AND COALESCE(p.is_archived, false) = false" : ""}
       ORDER BY dsp.display_order ASC, dsp.id ASC`,
      [setIds]
    ),
    db.query(
      `SELECT id, discovery_set_id, volume_ml, label, is_active, display_order
       FROM discovery_set_sizes
       WHERE discovery_set_id = ANY($1::int[])
         ${onlyActive ? "AND is_active = true" : ""}
       ORDER BY display_order ASC, volume_ml ASC, id ASC`,
      [setIds]
    ),
    db.query(
      `SELECT id, discovery_set_id, option_key, label, required_count, is_all, is_active, display_order
       FROM discovery_set_options
       WHERE discovery_set_id = ANY($1::int[])
         ${onlyActive ? "AND is_active = true" : ""}
       ORDER BY display_order ASC, id ASC`,
      [setIds]
    ),
    db.query(
      `SELECT p.id, p.discovery_set_id, p.option_id, p.size_id, p.price, p.is_active,
              o.option_key, s.volume_ml
       FROM discovery_set_pricing p
       JOIN discovery_set_options o ON o.id = p.option_id
       JOIN discovery_set_sizes s ON s.id = p.size_id
       WHERE p.discovery_set_id = ANY($1::int[])
         ${onlyActive ? "AND p.is_active = true AND o.is_active = true AND s.is_active = true" : ""}
       ORDER BY o.display_order ASC, s.display_order ASC, s.volume_ml ASC`,
      [setIds]
    ),
  ]);

  const bySet = new Map();
  for (const row of productsRes.rows) {
    if (!bySet.has(row.discovery_set_id)) bySet.set(row.discovery_set_id, []);
    bySet.get(row.discovery_set_id).push({
      id: row.id,
      name: row.name,
      brand: row.brand,
      image_url: row.image_url,
      category: row.category,
      gender: row.gender,
      type: row.type,
      is_archived: Boolean(row.is_archived),
      display_order: row.display_order,
      variants: row.variants || [],
    });
  }

  const sizesBySet = new Map();
  for (const row of sizesRes.rows) {
    if (!sizesBySet.has(row.discovery_set_id)) sizesBySet.set(row.discovery_set_id, []);
    sizesBySet.get(row.discovery_set_id).push({
      ...row,
      volume_ml: Number(row.volume_ml),
      label: row.label || formatMl(row.volume_ml),
    });
  }

  const optionsBySet = new Map();
  for (const row of optionsRes.rows) {
    if (!optionsBySet.has(row.discovery_set_id)) optionsBySet.set(row.discovery_set_id, []);
    optionsBySet.get(row.discovery_set_id).push({
      ...row,
      required_count: row.required_count === null ? null : Number(row.required_count),
    });
  }

  const pricingBySet = new Map();
  for (const row of pricingRes.rows) {
    if (!pricingBySet.has(row.discovery_set_id)) pricingBySet.set(row.discovery_set_id, []);
    pricingBySet.get(row.discovery_set_id).push({
      ...row,
      price: Number(row.price),
      volume_ml: Number(row.volume_ml),
    });
  }

  return setsRes.rows.map((s) => {
    const products = bySet.get(s.id) || [];
    const sizes = sizesBySet.get(s.id) || [];
    const options = optionsBySet.get(s.id) || [];
    const pricingMatrix = pricingBySet.get(s.id) || [];
    const allowedQuantities =
      options.length > 0
        ? options.map((o) => (o.is_all ? "all" : o.required_count))
        : Array.isArray(s.allowed_quantities)
        ? s.allowed_quantities
        : [];
    const pricingConfig =
      s.pricing_configuration && typeof s.pricing_configuration === "object"
        ? s.pricing_configuration
        : {};
    return {
      ...s,
      sizes,
      options,
      pricing_matrix: pricingMatrix,
      allowed_quantities: allowedQuantities,
      pricing_configuration: pricingConfig,
      starting_price: computeStartingPrice(pricingConfig, pricingMatrix, options, sizes, { onlyActive }),
      product_count: products.length,
      products,
    };
  });
}

async function resolveCoverImage(coverImage, name) {
  if (coverImage === undefined) return undefined;
  const clean = coverImage ? String(coverImage).trim() : null;
  if (clean && clean.startsWith("data:image/")) {
    const match = clean.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (match) {
      const mimeType = `image/${match[1].toLowerCase()}`;
      const buffer = Buffer.from(match[2], "base64");
      const uploaded = await uploadPerfumeImage({
        buffer,
        filename: `discovery_${slugify(name || "set")}`,
        mimeType,
      });
      return uploaded.imageUrl;
    }
  }
  return clean;
}

/**
 * Strict server-side validation for a Discovery Set cart item inside checkout.
 * Validates dynamic size variants, dynamic selection options, product membership,
 * and active pricing matrix rows directly from PostgreSQL. Never trusts frontend prices.
 */
export async function validateDiscoverySetCartItem(client, item) {
  const setId = Number(item.discoverySetId);
  if (!Number.isInteger(setId) || setId <= 0) {
    throw new Error("Invalid discovery set ID.");
  }

  const sets = await fetchSetsWithProducts(client, { onlyActive: true, id: setId });
  const set = sets[0];
  if (!set) {
    throw new Error(`Discovery set "${item.name || "Selected set"}" is no longer available.`);
  }

  const qty = Number(item.quantity);
  if (!Number.isSafeInteger(qty) || qty <= 0) {
    throw new Error(`Invalid quantity for "${set.name}".`);
  }

  // Resolve active selection option (from dynamic discovery_set_options first, fallback to legacy allowed_quantities)
  let optionObj = null;
  let sizeObj = null;
  let configuredPrice;
  let requiredCount;
  let qtyOptionKey;
  let optionLabel;

  if (set.options.length > 0 || item.optionId || item.sizeId) {
    if (item.optionId) {
      optionObj = set.options.find((o) => Number(o.id) === Number(item.optionId) && o.is_active);
    } else if (item.quantityOption !== undefined) {
      const rawKey = String(item.quantityOption).trim().toLowerCase();
      optionObj = set.options.find((o) => o.option_key === rawKey && o.is_active);
    }
    if (!optionObj) {
      throw new Error(`Selected quantity option is not available for ${set.name}.`);
    }

    qtyOptionKey = optionObj.option_key;
    optionLabel = optionObj.label;
    requiredCount = optionObj.is_all ? set.products.length : Number(optionObj.required_count);

    // Require an active size variant if sizes exist (or sizeId/sizeMl provided)
    if (set.sizes.length > 0 || item.sizeId || item.selectedSizeMl) {
      if (item.sizeId) {
        sizeObj = set.sizes.find((s) => Number(s.id) === Number(item.sizeId) && s.is_active);
      } else if (item.selectedSizeMl !== undefined && item.selectedSizeMl !== null) {
        const targetMl = Number(item.selectedSizeMl);
        sizeObj = set.sizes.find((s) => Number(s.volume_ml) === targetMl && s.is_active);
      }
      if (!sizeObj) {
        throw new Error(`Selected decant size is not available for ${set.name}.`);
      }

      const matrixRow = set.pricing_matrix.find(
        (m) => m.option_id === optionObj.id && m.size_id === sizeObj.id && m.is_active
      );
      if (!matrixRow) {
        throw new Error(`Pricing is not configured for ${set.name} (${optionObj.label} · ${sizeObj.label}).`);
      }
      configuredPrice = Number(matrixRow.price);
    } else {
      // Fallback to legacy flat pricing if set has options without sizes configured
      configuredPrice = Number(set.pricing_configuration?.[qtyOptionKey]);
    }
  } else {
    // Legacy path (no rows in discovery_set_options)
    qtyOptionKey = String(item.quantityOption ?? "").trim().toLowerCase();
    const allowedKeys = set.allowed_quantities.map((q) => String(q).toLowerCase());
    if (!allowedKeys.includes(qtyOptionKey)) {
      throw new Error(`Selected option "${qtyOptionKey}" is not permitted for ${set.name}.`);
    }
    requiredCount = qtyOptionKey === "all" ? set.products.length : Number(qtyOptionKey);
    optionLabel = qtyOptionKey === "all" ? `All ${requiredCount}` : `Pick ${requiredCount}`;
    configuredPrice = Number(set.pricing_configuration?.[qtyOptionKey]);
  }

  if (!Number.isFinite(configuredPrice) || configuredPrice <= 0) {
    throw new Error(`Pricing is not yet configured for "${set.name}".`);
  }

  if (!Number.isInteger(requiredCount) || requiredCount <= 0 || set.products.length < requiredCount) {
    throw new Error(`"${set.name}" does not have enough perfumes available for this option.`);
  }

  const rawSelectedIds = Array.isArray(item.selectedProductIds) ? item.selectedProductIds : [];
  if (rawSelectedIds.length !== requiredCount) {
    throw new Error(`Please select exactly ${requiredCount} perfume(s) for ${set.name}.`);
  }
  const uniqueSelectedIds = [...new Set(rawSelectedIds.map((id) => Number(id)).filter((n) => Number.isInteger(n) && n > 0))];
  if (uniqueSelectedIds.length !== requiredCount) {
    throw new Error(`Duplicate or invalid perfume selection for ${set.name}.`);
  }

  const productMap = new Map(set.products.map((p) => [p.id, p]));
  const sizeMl = sizeObj ? Number(sizeObj.volume_ml) : null;
  const sizeLabel = sizeObj ? sizeObj.label : null;
  const totalVolumeMl = sizeMl !== null ? Math.round(requiredCount * sizeMl * 100) / 100 : null;

  const selectedProducts = [];
  for (const pid of uniqueSelectedIds) {
    const p = productMap.get(pid);
    if (!p) {
      throw new Error(`One or more selected perfumes are not part of ${set.name}.`);
    }
    selectedProducts.push({
      id: p.id,
      name: p.name,
      brand: p.brand || null,
      size_ml: sizeMl,
    });
  }

  const lineTotal = (Math.round(configuredPrice * 100) * qty) / 100;
  const displayName = sizeLabel
    ? `${set.name} (${optionLabel} · ${sizeLabel} each)`
    : `${set.name} (${optionLabel})`;

  return {
    itemType: "discovery_set",
    discoverySetId: set.id,
    productId: null,
    variantId: null,
    name: displayName,
    size_ml: requiredCount,
    selectedSizeMl: sizeMl,
    selectedSizeLabel: sizeLabel,
    totalVolumeMl,
    optionId: optionObj ? optionObj.id : null,
    sizeId: sizeObj ? sizeObj.id : null,
    variant_type: "discovery_set",
    quantityOption: qtyOptionKey,
    selectedProducts,
    price: configuredPrice,
    quantity: qty,
    image_url: set.cover_image || set.products[0]?.image_url || null,
    lineTotal,
  };
}

// ─── PUBLIC ENDPOINTS ──────────────────────────────────────────────────────────

export const getPublicDiscoverySets = async (_req, res) => {
  try {
    const sets = await fetchSetsWithProducts(pool, { onlyActive: true });
    res.json(sets);
  } catch (error) {
    console.error("Get public discovery sets error:", error);
    res.status(500).json({ message: "Failed to load discovery sets." });
  }
};

export const getPublicDiscoverySetBySlug = async (req, res) => {
  try {
    const slug = slugify(req.params.slug);
    if (!slug) {
      return res.status(404).json({ message: "Discovery set not found." });
    }
    const sets = await fetchSetsWithProducts(pool, { onlyActive: true, slug });
    if (sets.length === 0) {
      return res.status(404).json({ message: "Discovery set not found." });
    }
    res.json(sets[0]);
  } catch (error) {
    console.error("Get discovery set by slug error:", error);
    res.status(500).json({ message: "Failed to load discovery set." });
  }
};

// ─── ADMIN ENDPOINTS: SETS ─────────────────────────────────────────────────────

export const getAdminDiscoverySets = async (_req, res) => {
  try {
    const sets = await fetchSetsWithProducts(pool, { onlyActive: false });
    res.json(sets);
  } catch (error) {
    console.error("Get admin discovery sets error:", error);
    res.status(500).json({ message: "Failed to load discovery sets." });
  }
};

/**
 * Atomically syncs quantity-wise size & price rows inside a transaction.
 * Structure: [{ option_key, label, is_all, required_count, sizes: [{ volume_ml, price }] }]
 * Reuses discovery_set_sizes records (no duplicate sizes) and stores independent prices per option.
 */
async function syncQuantityPricing(client, setId, quantityPricing, selectionType = "multiple") {
  const keptOptionIds = [];

  for (let i = 0; i < quantityPricing.length; i++) {
    const group = quantityPricing[i];
    const isAll = Boolean(group.is_all) || String(group.option_key || "").toLowerCase() === "all";
    const requiredCount = isAll ? null : Number(group.required_count ?? group.option_key);
    if (!isAll && (!Number.isInteger(requiredCount) || requiredCount <= 0)) {
      const err = new Error("Invalid selection quantity.");
      err.status = 400;
      throw err;
    }

    const optionKey = isAll ? "all" : String(requiredCount);
    const label = group.label
      ? String(group.label).trim().slice(0, 60)
      : isAll
      ? "All Perfumes"
      : selectionType === "fixed"
      ? `Fixed ${optionKey}`
      : `Pick ${optionKey}`;

    const optRow = (
      await client.query(
        `INSERT INTO discovery_set_options
           (discovery_set_id, option_key, label, required_count, is_all, is_active, display_order)
         VALUES ($1, $2, $3, $4, $5, true, $6)
         ON CONFLICT (discovery_set_id, option_key)
         DO UPDATE SET label = EXCLUDED.label, required_count = EXCLUDED.required_count,
                       is_all = EXCLUDED.is_all, is_active = true, display_order = EXCLUDED.display_order
         RETURNING id`,
        [setId, optionKey, label, requiredCount, isAll, i]
      )
    ).rows[0];
    keptOptionIds.push(optRow.id);

    const rawSizes = Array.isArray(group.sizes) ? group.sizes : [];
    const seenVolumes = new Set();
    const keptPricingIds = [];

    for (const entry of rawSizes) {
      if (entry.volume_ml === "" && entry.price === "") continue;
      const vol = Number(entry.volume_ml);
      const price = Number(entry.price);
      if (!Number.isFinite(vol) || vol <= 0) {
        const err = new Error(`Invalid decant size (ml) under "${label}".`);
        err.status = 400;
        throw err;
      }
      if (!Number.isFinite(price) || price <= 0) {
        const err = new Error(`Invalid price (₹) for ${formatMl(vol)} under "${label}".`);
        err.status = 400;
        throw err;
      }
      const volKey = vol.toFixed(2);
      if (seenVolumes.has(volKey)) {
        const err = new Error(`Duplicate size ${formatMl(vol)} under "${label}". Each size can appear only once per quantity.`);
        err.status = 409;
        throw err;
      }
      seenVolumes.add(volKey);

      let sizeRow = (
        await client.query(
          "SELECT id FROM discovery_set_sizes WHERE discovery_set_id = $1 AND volume_ml = $2",
          [setId, vol]
        )
      ).rows[0];
      if (!sizeRow) {
        const nextOrder = Number(
          (
            await client.query(
              "SELECT COALESCE(MAX(display_order), -1) + 1 AS next_order FROM discovery_set_sizes WHERE discovery_set_id = $1",
              [setId]
            )
          ).rows[0].next_order
        );
        sizeRow = (
          await client.query(
            `INSERT INTO discovery_set_sizes (discovery_set_id, volume_ml, label, is_active, display_order)
             VALUES ($1, $2, $3, true, $4)
             RETURNING id`,
            [setId, vol, formatMl(vol), nextOrder]
          )
        ).rows[0];
      } else {
        await client.query("UPDATE discovery_set_sizes SET is_active = true WHERE id = $1", [sizeRow.id]);
      }

      const prRow = (
        await client.query(
          `INSERT INTO discovery_set_pricing (discovery_set_id, option_id, size_id, price, is_active, updated_at)
           VALUES ($1, $2, $3, $4, true, NOW())
           ON CONFLICT (discovery_set_id, option_id, size_id)
           DO UPDATE SET price = EXCLUDED.price, is_active = true, updated_at = NOW()
           RETURNING id`,
          [setId, optRow.id, sizeRow.id, Math.round(price * 100) / 100]
        )
      ).rows[0];
      keptPricingIds.push(prRow.id);
    }

    if (keptPricingIds.length > 0) {
      await client.query(
        "DELETE FROM discovery_set_pricing WHERE discovery_set_id = $1 AND option_id = $2 AND NOT (id = ANY($3::int[]))",
        [setId, optRow.id, keptPricingIds]
      );
    } else {
      await client.query(
        "DELETE FROM discovery_set_pricing WHERE discovery_set_id = $1 AND option_id = $2",
        [setId, optRow.id]
      );
    }
  }

  if (keptOptionIds.length > 0) {
    await client.query(
      "DELETE FROM discovery_set_options WHERE discovery_set_id = $1 AND NOT (id = ANY($2::int[]))",
      [setId, keptOptionIds]
    );
  } else {
    await client.query("DELETE FROM discovery_set_options WHERE discovery_set_id = $1", [setId]);
  }
}

export const createDiscoverySet = async (req, res) => {
  const client = await pool.connect();
  try {
    const {
      name,
      slug: rawSlug,
      description = "",
      cover_image,
      selection_type = "multiple",
      allowed_quantities = [],
      pricing_configuration = {},
      quantity_pricing,
      is_active = true,
      display_order = 0,
      product_ids = [],
    } = req.body || {};

    if (!name || !String(name).trim()) {
      return res.status(400).json({ message: "Discovery set name is required." });
    }
    const cleanSlug = slugify(rawSlug || name);
    if (!cleanSlug) {
      return res.status(400).json({ message: "A valid URL slug is required." });
    }

    const cleanSelectionType = VALID_SELECTION_TYPES.has(selection_type) ? selection_type : "multiple";
    const cleanAllowed = normalizeAllowedQuantities(allowed_quantities, cleanSelectionType);
    const cleanPricing = normalizePricingConfig(pricing_configuration);
    const cleanCover = await resolveCoverImage(cover_image, name);

    await client.query("BEGIN");

    const inserted = await client.query(
      `INSERT INTO discovery_sets
         (name, slug, description, cover_image, selection_type, allowed_quantities, pricing_configuration, is_active, display_order)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9)
       RETURNING id`,
      [
        String(name).trim(),
        cleanSlug,
        description ? String(description).trim() : null,
        cleanCover ?? null,
        cleanSelectionType,
        JSON.stringify(cleanAllowed),
        JSON.stringify(cleanPricing),
        Boolean(is_active),
        Number.isInteger(Number(display_order)) ? Number(display_order) : 0,
      ]
    );

    const setId = inserted.rows[0].id;

    // Sync dynamic options & quantity-wise size prices if provided
    if (Array.isArray(quantity_pricing)) {
      await syncQuantityPricing(client, setId, quantity_pricing, cleanSelectionType);
    } else {
      for (let i = 0; i < cleanAllowed.length; i++) {
        const q = cleanAllowed[i];
        const isAll = String(q).toLowerCase() === "all";
        const key = isAll ? "all" : String(q);
        const label = isAll ? "All Perfumes" : cleanSelectionType === "fixed" ? `Fixed ${key}` : `Pick ${key}`;
        await client.query(
          `INSERT INTO discovery_set_options
             (discovery_set_id, option_key, label, required_count, is_all, is_active, display_order)
           VALUES ($1, $2, $3, $4, $5, true, $6)
           ON CONFLICT (discovery_set_id, option_key) DO NOTHING`,
          [setId, key, label, isAll ? null : Number(q), isAll, i]
        );
      }
    }

    if (Array.isArray(product_ids) && product_ids.length > 0) {
      const uniqueIds = [...new Set(product_ids.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0))];
      for (let i = 0; i < uniqueIds.length; i++) {
        await client.query(
          `INSERT INTO discovery_set_products (discovery_set_id, product_id, display_order)
           VALUES ($1, $2, $3)
           ON CONFLICT (discovery_set_id, product_id) DO NOTHING`,
          [setId, uniqueIds[i], i]
        );
      }
    }

    await client.query("COMMIT");
    const [fullSet] = await fetchSetsWithProducts(pool, { id: setId });
    res.status(201).json({ message: "Discovery set created successfully.", discoverySet: fullSet });
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.status) {
      return res.status(error.status).json({ message: error.message });
    }
    if (error.code === "23505") {
      return res.status(409).json({ message: "A discovery set with this slug already exists." });
    }
    console.error("Create discovery set error:", error);
    res.status(500).json({ message: "Failed to create discovery set." });
  } finally {
    client.release();
  }
};

export const updateDiscoverySet = async (req, res) => {
  const client = await pool.connect();
  try {
    const numericId = Number(req.params.id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return res.status(400).json({ message: "Invalid discovery set ID." });
    }

    const existingRes = await client.query("SELECT * FROM discovery_sets WHERE id = $1", [numericId]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ message: "Discovery set not found." });
    }
    const existing = existingRes.rows[0];

    const {
      name,
      slug: rawSlug,
      description,
      cover_image,
      selection_type,
      allowed_quantities,
      pricing_configuration,
      quantity_pricing,
      is_active,
      display_order,
    } = req.body || {};

    const nextName = name !== undefined ? String(name).trim() : existing.name;
    if (!nextName) {
      return res.status(400).json({ message: "Discovery set name cannot be empty." });
    }
    const nextSlug = rawSlug !== undefined ? slugify(rawSlug) : existing.slug;
    if (!nextSlug) {
      return res.status(400).json({ message: "A valid URL slug is required." });
    }
    const nextSelectionType =
      selection_type !== undefined && VALID_SELECTION_TYPES.has(selection_type)
        ? selection_type
        : existing.selection_type;
    const nextAllowed =
      allowed_quantities !== undefined
        ? normalizeAllowedQuantities(allowed_quantities, nextSelectionType)
        : existing.allowed_quantities;
    const nextPricing =
      pricing_configuration !== undefined
        ? normalizePricingConfig(pricing_configuration)
        : existing.pricing_configuration;
    const nextCover =
      cover_image !== undefined
        ? await resolveCoverImage(cover_image, nextName)
        : existing.cover_image;
    const nextDesc =
      description !== undefined ? (description ? String(description).trim() : null) : existing.description;
    const nextActive = is_active !== undefined ? Boolean(is_active) : existing.is_active;
    const nextOrder =
      display_order !== undefined && Number.isInteger(Number(display_order))
        ? Number(display_order)
        : existing.display_order;

    await client.query("BEGIN");

    await client.query(
      `UPDATE discovery_sets
       SET name = $1,
           slug = $2,
           description = $3,
           cover_image = $4,
           selection_type = $5,
           allowed_quantities = $6::jsonb,
           pricing_configuration = $7::jsonb,
           is_active = $8,
           display_order = $9,
           updated_at = NOW()
       WHERE id = $10`,
      [
        nextName,
        nextSlug,
        nextDesc,
        nextCover,
        nextSelectionType,
        JSON.stringify(nextAllowed),
        JSON.stringify(nextPricing),
        nextActive,
        nextOrder,
        numericId,
      ]
    );

    if (Array.isArray(quantity_pricing)) {
      await syncQuantityPricing(client, numericId, quantity_pricing, nextSelectionType);
    }

    await client.query("COMMIT");

    const [fullSet] = await fetchSetsWithProducts(pool, { id: numericId });
    res.json({ message: "Discovery set updated successfully.", discoverySet: fullSet });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error.status) {
      return res.status(error.status).json({ message: error.message });
    }
    if (error.code === "23505") {
      return res.status(409).json({ message: "Another discovery set already uses this slug." });
    }
    console.error("Update discovery set error:", error);
    res.status(500).json({ message: "Failed to update discovery set." });
  } finally {
    client.release();
  }
};

export const deleteDiscoverySet = async (req, res) => {
  try {
    const numericId = Number(req.params.id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return res.status(400).json({ message: "Invalid discovery set ID." });
    }
    const result = await pool.query("DELETE FROM discovery_sets WHERE id = $1 RETURNING id, name", [numericId]);
    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Discovery set not found." });
    }
    res.json({ message: `"${result.rows[0].name}" deleted successfully.`, id: numericId });
  } catch (error) {
    console.error("Delete discovery set error:", error);
    res.status(500).json({ message: "Failed to delete discovery set." });
  }
};

// ─── ADMIN ENDPOINTS: PRODUCTS ─────────────────────────────────────────────────

export const addProductToDiscoverySet = async (req, res) => {
  try {
    const setId = Number(req.params.id);
    const productId = Number(req.body?.productId ?? req.body?.product_id);
    if (!Number.isInteger(setId) || setId <= 0 || !Number.isInteger(productId) || productId <= 0) {
      return res.status(400).json({ message: "Valid discovery set ID and product ID are required." });
    }

    const setCheck = await pool.query("SELECT id FROM discovery_sets WHERE id = $1", [setId]);
    if (setCheck.rows.length === 0) return res.status(404).json({ message: "Discovery set not found." });

    const prodCheck = await pool.query("SELECT id FROM products WHERE id = $1", [productId]);
    if (prodCheck.rows.length === 0) return res.status(404).json({ message: "Product not found." });

    const orderRes = await pool.query(
      "SELECT COALESCE(MAX(display_order), -1) + 1 AS next_order FROM discovery_set_products WHERE discovery_set_id = $1",
      [setId]
    );
    const nextOrder = Number(orderRes.rows[0].next_order) || 0;

    const ins = await pool.query(
      `INSERT INTO discovery_set_products (discovery_set_id, product_id, display_order)
       VALUES ($1, $2, $3)
       ON CONFLICT (discovery_set_id, product_id) DO NOTHING
       RETURNING id`,
      [setId, productId, nextOrder]
    );

    if (ins.rows.length === 0) {
      return res.status(409).json({ message: "This perfume is already in the discovery set." });
    }

    const [fullSet] = await fetchSetsWithProducts(pool, { id: setId });
    res.status(201).json({ message: "Perfume added to discovery set.", discoverySet: fullSet });
  } catch (error) {
    console.error("Add product to discovery set error:", error);
    res.status(500).json({ message: "Failed to add perfume to discovery set." });
  }
};

export const removeProductFromDiscoverySet = async (req, res) => {
  try {
    const setId = Number(req.params.id);
    const productId = Number(req.params.productId);
    if (!Number.isInteger(setId) || setId <= 0 || !Number.isInteger(productId) || productId <= 0) {
      return res.status(400).json({ message: "Valid discovery set ID and product ID are required." });
    }

    await pool.query(
      "DELETE FROM discovery_set_products WHERE discovery_set_id = $1 AND product_id = $2",
      [setId, productId]
    );

    const [fullSet] = await fetchSetsWithProducts(pool, { id: setId });
    if (!fullSet) return res.status(404).json({ message: "Discovery set not found." });
    res.json({ message: "Perfume removed from discovery set.", discoverySet: fullSet });
  } catch (error) {
    console.error("Remove product from discovery set error:", error);
    res.status(500).json({ message: "Failed to remove perfume from discovery set." });
  }
};

export const reorderDiscoverySetProducts = async (req, res) => {
  const client = await pool.connect();
  try {
    const setId = Number(req.params.id);
    const productIds = Array.isArray(req.body?.productIds ?? req.body?.product_ids)
      ? (req.body.productIds ?? req.body.product_ids).map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0)
      : null;

    if (!Number.isInteger(setId) || setId <= 0 || !productIds || productIds.length === 0) {
      return res.status(400).json({ message: "Valid discovery set ID and productIds array are required." });
    }

    await client.query("BEGIN");
    for (let i = 0; i < productIds.length; i++) {
      await client.query(
        `UPDATE discovery_set_products
         SET display_order = $1
         WHERE discovery_set_id = $2 AND product_id = $3`,
        [i, setId, productIds[i]]
      );
    }
    await client.query("COMMIT");

    const [fullSet] = await fetchSetsWithProducts(pool, { id: setId });
    if (!fullSet) return res.status(404).json({ message: "Discovery set not found." });
    res.json({ message: "Perfume order updated.", discoverySet: fullSet });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Reorder discovery set products error:", error);
    res.status(500).json({ message: "Failed to reorder perfumes." });
  } finally {
    client.release();
  }
};

// ─── ADMIN ENDPOINTS: DYNAMIC DECANT SIZES ─────────────────────────────────────

export const addDiscoverySetSize = async (req, res) => {
  try {
    const setId = Number(req.params.id);
    const volumeMl = Number(req.body?.volume_ml ?? req.body?.volumeMl);
    const label = req.body?.label ? String(req.body.label).trim().slice(0, 40) : formatMl(volumeMl);
    const isActive = req.body?.is_active !== undefined ? Boolean(req.body.is_active) : true;
    const displayOrder = req.body?.display_order !== undefined ? Number(req.body.display_order) : null;

    if (!Number.isInteger(setId) || setId <= 0) {
      return res.status(400).json({ message: "Invalid discovery set ID." });
    }
    if (!Number.isFinite(volumeMl) || volumeMl <= 0) {
      return res.status(400).json({ message: "Size volume (ml) must be a positive number." });
    }

    const orderVal =
      Number.isInteger(displayOrder) && displayOrder >= 0
        ? displayOrder
        : Number(
            (
              await pool.query(
                "SELECT COALESCE(MAX(display_order), -1) + 1 AS next_order FROM discovery_set_sizes WHERE discovery_set_id = $1",
                [setId]
              )
            ).rows[0].next_order
          );

    await pool.query(
      `INSERT INTO discovery_set_sizes (discovery_set_id, volume_ml, label, is_active, display_order)
       VALUES ($1, $2, $3, $4, $5)`,
      [setId, volumeMl, label || formatMl(volumeMl), isActive, orderVal]
    );

    const [fullSet] = await fetchSetsWithProducts(pool, { id: setId });
    if (!fullSet) return res.status(404).json({ message: "Discovery set not found." });
    res.status(201).json({ message: `Added ${formatMl(volumeMl)} size variant.`, discoverySet: fullSet });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({ message: "This size (ml) already exists for this discovery set." });
    }
    console.error("Add discovery set size error:", error);
    res.status(500).json({ message: "Failed to add size variant." });
  }
};

export const updateDiscoverySetSize = async (req, res) => {
  try {
    const setId = Number(req.params.id);
    const sizeId = Number(req.params.sizeId);
    if (!Number.isInteger(setId) || setId <= 0 || !Number.isInteger(sizeId) || sizeId <= 0) {
      return res.status(400).json({ message: "Invalid discovery set or size ID." });
    }

    const existingRes = await pool.query(
      "SELECT * FROM discovery_set_sizes WHERE id = $1 AND discovery_set_id = $2",
      [sizeId, setId]
    );
    if (existingRes.rows.length === 0) return res.status(404).json({ message: "Size variant not found." });
    const existing = existingRes.rows[0];

    const nextVolume =
      req.body?.volume_ml !== undefined ? Number(req.body.volume_ml) : Number(existing.volume_ml);
    if (!Number.isFinite(nextVolume) || nextVolume <= 0) {
      return res.status(400).json({ message: "Size volume (ml) must be a positive number." });
    }
    const nextLabel =
      req.body?.label !== undefined ? String(req.body.label).trim().slice(0, 40) || formatMl(nextVolume) : existing.label;
    const nextActive = req.body?.is_active !== undefined ? Boolean(req.body.is_active) : existing.is_active;
    const nextOrder =
      req.body?.display_order !== undefined && Number.isInteger(Number(req.body.display_order))
        ? Number(req.body.display_order)
        : existing.display_order;

    await pool.query(
      `UPDATE discovery_set_sizes
       SET volume_ml = $1, label = $2, is_active = $3, display_order = $4
       WHERE id = $5 AND discovery_set_id = $6`,
      [nextVolume, nextLabel, nextActive, nextOrder, sizeId, setId]
    );

    const [fullSet] = await fetchSetsWithProducts(pool, { id: setId });
    res.json({ message: "Size variant updated.", discoverySet: fullSet });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({ message: "Another size variant with this volume already exists." });
    }
    console.error("Update discovery set size error:", error);
    res.status(500).json({ message: "Failed to update size variant." });
  }
};

export const deleteDiscoverySetSize = async (req, res) => {
  try {
    const setId = Number(req.params.id);
    const sizeId = Number(req.params.sizeId);
    if (!Number.isInteger(setId) || setId <= 0 || !Number.isInteger(sizeId) || sizeId <= 0) {
      return res.status(400).json({ message: "Invalid discovery set or size ID." });
    }
    const del = await pool.query(
      "DELETE FROM discovery_set_sizes WHERE id = $1 AND discovery_set_id = $2 RETURNING id",
      [sizeId, setId]
    );
    if (del.rows.length === 0) return res.status(404).json({ message: "Size variant not found." });

    const [fullSet] = await fetchSetsWithProducts(pool, { id: setId });
    res.json({ message: "Size variant deleted.", discoverySet: fullSet });
  } catch (error) {
    console.error("Delete discovery set size error:", error);
    res.status(500).json({ message: "Failed to delete size variant." });
  }
};

// ─── ADMIN ENDPOINTS: DYNAMIC SELECTION OPTIONS ────────────────────────────────

export const addDiscoverySetOption = async (req, res) => {
  try {
    const setId = Number(req.params.id);
    const isAll = Boolean(req.body?.is_all);
    const requiredCount = isAll ? null : Number(req.body?.required_count ?? req.body?.requiredCount);
    const rawLabel = req.body?.label ? String(req.body.label).trim().slice(0, 60) : "";
    const isActive = req.body?.is_active !== undefined ? Boolean(req.body.is_active) : true;

    if (!Number.isInteger(setId) || setId <= 0) {
      return res.status(400).json({ message: "Invalid discovery set ID." });
    }
    if (!isAll && (!Number.isInteger(requiredCount) || requiredCount <= 0)) {
      return res.status(400).json({ message: "Required perfume count must be a positive integer." });
    }

    const optionKey = isAll ? "all" : String(requiredCount);
    const label = rawLabel || (isAll ? "All Perfumes" : `Pick ${requiredCount}`);
    const orderVal = Number(
      (
        await pool.query(
          "SELECT COALESCE(MAX(display_order), -1) + 1 AS next_order FROM discovery_set_options WHERE discovery_set_id = $1",
          [setId]
        )
      ).rows[0].next_order
    );

    await pool.query(
      `INSERT INTO discovery_set_options
         (discovery_set_id, option_key, label, required_count, is_all, is_active, display_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [setId, optionKey, label, requiredCount, isAll, isActive, orderVal]
    );

    const [fullSet] = await fetchSetsWithProducts(pool, { id: setId });
    if (!fullSet) return res.status(404).json({ message: "Discovery set not found." });
    res.status(201).json({ message: `Added option "${label}".`, discoverySet: fullSet });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({ message: "This selection option already exists for this set." });
    }
    console.error("Add discovery set option error:", error);
    res.status(500).json({ message: "Failed to add selection option." });
  }
};

export const updateDiscoverySetOption = async (req, res) => {
  try {
    const setId = Number(req.params.id);
    const optionId = Number(req.params.optionId);
    if (!Number.isInteger(setId) || setId <= 0 || !Number.isInteger(optionId) || optionId <= 0) {
      return res.status(400).json({ message: "Invalid discovery set or option ID." });
    }

    const existingRes = await pool.query(
      "SELECT * FROM discovery_set_options WHERE id = $1 AND discovery_set_id = $2",
      [optionId, setId]
    );
    if (existingRes.rows.length === 0) return res.status(404).json({ message: "Selection option not found." });
    const existing = existingRes.rows[0];

    const nextIsAll = req.body?.is_all !== undefined ? Boolean(req.body.is_all) : existing.is_all;
    const nextCount = nextIsAll
      ? null
      : req.body?.required_count !== undefined
      ? Number(req.body.required_count)
      : existing.required_count;
    if (!nextIsAll && (!Number.isInteger(nextCount) || nextCount <= 0)) {
      return res.status(400).json({ message: "Required perfume count must be a positive integer." });
    }
    const nextKey = nextIsAll ? "all" : String(nextCount);
    const nextLabel =
      req.body?.label !== undefined
        ? String(req.body.label).trim().slice(0, 60) || (nextIsAll ? "All Perfumes" : `Pick ${nextCount}`)
        : existing.label;
    const nextActive = req.body?.is_active !== undefined ? Boolean(req.body.is_active) : existing.is_active;
    const nextOrder =
      req.body?.display_order !== undefined && Number.isInteger(Number(req.body.display_order))
        ? Number(req.body.display_order)
        : existing.display_order;

    await pool.query(
      `UPDATE discovery_set_options
       SET option_key = $1, label = $2, required_count = $3, is_all = $4, is_active = $5, display_order = $6
       WHERE id = $7 AND discovery_set_id = $8`,
      [nextKey, nextLabel, nextCount, nextIsAll, nextActive, nextOrder, optionId, setId]
    );

    const [fullSet] = await fetchSetsWithProducts(pool, { id: setId });
    res.json({ message: "Selection option updated.", discoverySet: fullSet });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({ message: "Another option with this quantity already exists." });
    }
    console.error("Update discovery set option error:", error);
    res.status(500).json({ message: "Failed to update selection option." });
  }
};

export const deleteDiscoverySetOption = async (req, res) => {
  try {
    const setId = Number(req.params.id);
    const optionId = Number(req.params.optionId);
    if (!Number.isInteger(setId) || setId <= 0 || !Number.isInteger(optionId) || optionId <= 0) {
      return res.status(400).json({ message: "Invalid discovery set or option ID." });
    }
    const del = await pool.query(
      "DELETE FROM discovery_set_options WHERE id = $1 AND discovery_set_id = $2 RETURNING id",
      [optionId, setId]
    );
    if (del.rows.length === 0) return res.status(404).json({ message: "Selection option not found." });

    const [fullSet] = await fetchSetsWithProducts(pool, { id: setId });
    res.json({ message: "Selection option deleted.", discoverySet: fullSet });
  } catch (error) {
    console.error("Delete discovery set option error:", error);
    res.status(500).json({ message: "Failed to delete selection option." });
  }
};

// ─── ADMIN ENDPOINT: ATOMIC PRICING MATRIX SAVE ────────────────────────────────

export const saveDiscoverySetPricingMatrix = async (req, res) => {
  const client = await pool.connect();
  try {
    const setId = Number(req.params.id);
    const entries = Array.isArray(req.body?.entries) ? req.body.entries : null;
    if (!Number.isInteger(setId) || setId <= 0 || !entries) {
      return res.status(400).json({ message: "Valid discovery set ID and entries array are required." });
    }

    const setCheck = await client.query("SELECT id FROM discovery_sets WHERE id = $1", [setId]);
    if (setCheck.rows.length === 0) return res.status(404).json({ message: "Discovery set not found." });

    await client.query("BEGIN");

    for (const entry of entries) {
      const optionId = Number(entry.option_id ?? entry.optionId);
      const sizeId = Number(entry.size_id ?? entry.sizeId);
      if (!Number.isInteger(optionId) || optionId <= 0 || !Number.isInteger(sizeId) || sizeId <= 0) {
        continue;
      }

      const rawPrice = entry.price;
      if (rawPrice === "" || rawPrice === null || rawPrice === undefined) {
        await client.query(
          "DELETE FROM discovery_set_pricing WHERE discovery_set_id = $1 AND option_id = $2 AND size_id = $3",
          [setId, optionId, sizeId]
        );
        continue;
      }

      const price = Number(rawPrice);
      if (!Number.isFinite(price) || price <= 0) {
        await client.query("ROLLBACK");
        return res.status(400).json({ message: "All configured prices must be positive numbers." });
      }
      const isActive = entry.is_active !== undefined ? Boolean(entry.is_active) : true;

      await client.query(
        `INSERT INTO discovery_set_pricing (discovery_set_id, option_id, size_id, price, is_active, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (discovery_set_id, option_id, size_id)
         DO UPDATE SET price = EXCLUDED.price, is_active = EXCLUDED.is_active, updated_at = NOW()`,
        [setId, optionId, sizeId, Math.round(price * 100) / 100, isActive]
      );
    }

    await client.query("COMMIT");
    const [fullSet] = await fetchSetsWithProducts(pool, { id: setId });
    res.json({ message: "Pricing matrix saved successfully.", discoverySet: fullSet });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Save discovery set pricing matrix error:", error);
    res.status(500).json({ message: "Failed to save pricing matrix." });
  } finally {
    client.release();
  }
};

// ─── ADMIN ENDPOINTS: QUANTITY-WISE SIZE & PRICE ENTRIES ───────────────────────

export const addDiscoverySetOptionSizePrice = async (req, res) => {
  const client = await pool.connect();
  try {
    const setId = Number(req.params.id);
    const optionId = Number(req.params.optionId);
    const volumeMl = Number(req.body?.volume_ml ?? req.body?.volumeMl);
    const price = Number(req.body?.price);

    if (!Number.isInteger(setId) || setId <= 0 || !Number.isInteger(optionId) || optionId <= 0) {
      return res.status(400).json({ message: "Valid discovery set ID and selection option ID are required." });
    }
    if (!Number.isFinite(volumeMl) || volumeMl <= 0) {
      return res.status(400).json({ message: "Decant size (ml) must be a positive number." });
    }
    if (!Number.isFinite(price) || price <= 0) {
      return res.status(400).json({ message: "Price (₹) must be a positive amount." });
    }

    await client.query("BEGIN");

    const optCheck = await client.query(
      "SELECT id FROM discovery_set_options WHERE id = $1 AND discovery_set_id = $2",
      [optionId, setId]
    );
    if (optCheck.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ message: "Selection option not found." });
    }

    // Reuse existing size record for (setId, volumeMl) or create it without duplicates
    let sizeRow = (
      await client.query(
        "SELECT id FROM discovery_set_sizes WHERE discovery_set_id = $1 AND volume_ml = $2",
        [setId, volumeMl]
      )
    ).rows[0];

    if (!sizeRow) {
      const nextOrder = Number(
        (
          await client.query(
            "SELECT COALESCE(MAX(display_order), -1) + 1 AS next_order FROM discovery_set_sizes WHERE discovery_set_id = $1",
            [setId]
          )
        ).rows[0].next_order
      );
      sizeRow = (
        await client.query(
          `INSERT INTO discovery_set_sizes (discovery_set_id, volume_ml, label, is_active, display_order)
           VALUES ($1, $2, $3, true, $4)
           RETURNING id`,
          [setId, volumeMl, formatMl(volumeMl), nextOrder]
        )
      ).rows[0];
    } else {
      await client.query("UPDATE discovery_set_sizes SET is_active = true WHERE id = $1", [sizeRow.id]);
    }

    // Prevent duplicate size inside the same selection quantity
    const dupCheck = await client.query(
      "SELECT id FROM discovery_set_pricing WHERE discovery_set_id = $1 AND option_id = $2 AND size_id = $3",
      [setId, optionId, sizeRow.id]
    );
    if (dupCheck.rows.length > 0) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        message: `${formatMl(volumeMl)} already exists under this selection quantity. Use Edit to change its price.`,
      });
    }

    await client.query(
      `INSERT INTO discovery_set_pricing (discovery_set_id, option_id, size_id, price, is_active, updated_at)
       VALUES ($1, $2, $3, $4, true, NOW())`,
      [setId, optionId, sizeRow.id, Math.round(price * 100) / 100]
    );

    await client.query("COMMIT");
    const [fullSet] = await fetchSetsWithProducts(pool, { id: setId });
    res.status(201).json({ message: `Added ${formatMl(volumeMl)} – ₹${price}.`, discoverySet: fullSet });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Add option size price error:", error);
    res.status(500).json({ message: "Failed to add size variant." });
  } finally {
    client.release();
  }
};

export const updateDiscoverySetOptionSizePrice = async (req, res) => {
  const client = await pool.connect();
  try {
    const setId = Number(req.params.id);
    const optionId = Number(req.params.optionId);
    const pricingId = Number(req.params.pricingId);
    const volumeMl = Number(req.body?.volume_ml ?? req.body?.volumeMl);
    const price = Number(req.body?.price);

    if (
      !Number.isInteger(setId) || setId <= 0 ||
      !Number.isInteger(optionId) || optionId <= 0 ||
      !Number.isInteger(pricingId) || pricingId <= 0
    ) {
      return res.status(400).json({ message: "Invalid discovery set, option, or pricing ID." });
    }
    if (!Number.isFinite(volumeMl) || volumeMl <= 0) {
      return res.status(400).json({ message: "Decant size (ml) must be a positive number." });
    }
    if (!Number.isFinite(price) || price <= 0) {
      return res.status(400).json({ message: "Price (₹) must be a positive amount." });
    }

    await client.query("BEGIN");

    const existingRes = await client.query(
      "SELECT * FROM discovery_set_pricing WHERE id = $1 AND discovery_set_id = $2 AND option_id = $3",
      [pricingId, setId, optionId]
    );
    if (existingRes.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ message: "Size-price entry not found." });
    }

    // Resolve target size_id (reuse or create)
    let sizeRow = (
      await client.query(
        "SELECT id FROM discovery_set_sizes WHERE discovery_set_id = $1 AND volume_ml = $2",
        [setId, volumeMl]
      )
    ).rows[0];

    if (!sizeRow) {
      const nextOrder = Number(
        (
          await client.query(
            "SELECT COALESCE(MAX(display_order), -1) + 1 AS next_order FROM discovery_set_sizes WHERE discovery_set_id = $1",
            [setId]
          )
        ).rows[0].next_order
      );
      sizeRow = (
        await client.query(
          `INSERT INTO discovery_set_sizes (discovery_set_id, volume_ml, label, is_active, display_order)
           VALUES ($1, $2, $3, true, $4)
           RETURNING id`,
          [setId, volumeMl, formatMl(volumeMl), nextOrder]
        )
      ).rows[0];
    }

    // Prevent duplicate size inside the same selection quantity
    const dupCheck = await client.query(
      "SELECT id FROM discovery_set_pricing WHERE discovery_set_id = $1 AND option_id = $2 AND size_id = $3 AND id <> $4",
      [setId, optionId, sizeRow.id, pricingId]
    );
    if (dupCheck.rows.length > 0) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        message: `${formatMl(volumeMl)} already exists under this selection quantity.`,
      });
    }

    await client.query(
      `UPDATE discovery_set_pricing
       SET size_id = $1, price = $2, is_active = true, updated_at = NOW()
       WHERE id = $3 AND discovery_set_id = $4 AND option_id = $5`,
      [sizeRow.id, Math.round(price * 100) / 100, pricingId, setId, optionId]
    );

    await client.query("COMMIT");
    const [fullSet] = await fetchSetsWithProducts(pool, { id: setId });
    res.json({ message: "Size variant updated.", discoverySet: fullSet });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Update option size price error:", error);
    res.status(500).json({ message: "Failed to update size variant." });
  } finally {
    client.release();
  }
};

export const deleteDiscoverySetOptionSizePrice = async (req, res) => {
  try {
    const setId = Number(req.params.id);
    const optionId = Number(req.params.optionId);
    const pricingId = Number(req.params.pricingId);

    if (
      !Number.isInteger(setId) || setId <= 0 ||
      !Number.isInteger(optionId) || optionId <= 0 ||
      !Number.isInteger(pricingId) || pricingId <= 0
    ) {
      return res.status(400).json({ message: "Invalid discovery set, option, or pricing ID." });
    }

    const del = await pool.query(
      "DELETE FROM discovery_set_pricing WHERE id = $1 AND discovery_set_id = $2 AND option_id = $3 RETURNING id",
      [pricingId, setId, optionId]
    );
    if (del.rows.length === 0) {
      return res.status(404).json({ message: "Size-price entry not found." });
    }

    const [fullSet] = await fetchSetsWithProducts(pool, { id: setId });
    res.json({ message: "Size variant removed.", discoverySet: fullSet });
  } catch (error) {
    console.error("Delete option size price error:", error);
    res.status(500).json({ message: "Failed to remove size variant." });
  }
};

export const getDiscoverySetsStorefrontStatus = async (_req, res) => {
  try {
    const status = await getDiscoverySetsStatus();
    res.json({
      status,
      comingSoon: status === "coming_soon",
    });
  } catch (error) {
    console.error("Get discovery sets status error:", error);
    res.status(500).json({ message: "Failed to retrieve discovery sets storefront status." });
  }
};

export const updateDiscoverySetsStorefrontStatus = async (req, res) => {
  try {
    const status = await setDiscoverySetsStatus(req.body?.status);
    res.json({
      status,
      comingSoon: status === "coming_soon",
      message:
        status === "coming_soon"
          ? "Discovery Sets storefront is now set to Coming Soon."
          : "Discovery Sets storefront is now Active.",
    });
  } catch (error) {
    if (error?.status === 400) {
      return res.status(400).json({ message: error.message });
    }
    console.error("Update discovery sets status error:", error);
    res.status(500).json({ message: "Failed to update discovery sets storefront status." });
  }
};
