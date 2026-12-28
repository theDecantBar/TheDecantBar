console.log("PRODUCT CONTROLLER FILE LOADED");

import pool from "../config/db.js";
import { rankProductsBySearch } from "../utils/fuzzySearch.js";
import {
  ensureStockNotificationsSchema,
  isValidNotificationEmail,
  normalizeNotificationEmail,
  sendSubscriptionConfirmationEmail,
} from "../services/restockNotificationService.js";
import { formatVariantLabel } from "../utils/variantUtils.js";

// Fast in-memory cache for catalog products
let allProductsCache = null;
let allProductsCacheTime = 0;
const CACHE_LIFETIME_MS = 60 * 1000; // 60 seconds

export const invalidateProductCache = () => {
  allProductsCache = null;
  allProductsCacheTime = 0;
};

const parseMultiParam = (param) => {
  if (!param) return [];

  if (Array.isArray(param)) {
    return param
      .flatMap((p) => String(p).split(","))
      .map((s) => s.trim())
      .filter(Boolean);
  }

  return String(param)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
};

// GET ALL PRODUCTS
export const getProducts = async (req, res) => {
  try {
    const { search, category, gender, weather, type, limit } = req.query;

    const isDefaultCatalog =
      !search && !category && !gender && !weather && !type && !limit;

    if (
      isDefaultCatalog &&
      allProductsCache &&
      Date.now() - allProductsCacheTime < CACHE_LIFETIME_MS
    ) {
      return res.json(allProductsCache);
    }

    const conditions = [];
    const values = [];

    // Storefront only displays active (non-archived) perfumes with valid image URLs
    conditions.push("COALESCE(p.is_archived, false) = false");
    conditions.push("p.image_url IS NOT NULL AND TRIM(p.image_url) != ''");

    // Search query is ranked in JS with typo-tolerant fuzzy + prefix matching
    const searchTrimmed = search && typeof search === "string" ? search.trim() : "";
    const hasSearch = searchTrimmed !== "";
    const orderByClause = "ORDER BY p.created_at DESC";

    // Fragrance Classification / Category
    const categories = parseMultiParam(category);

    if (categories.length > 0) {
      const catClauses = [];

      categories.forEach((cat) => {
        values.push(`%${cat}%`);
        catClauses.push(`p.category ILIKE $${values.length}`);
      });

      conditions.push(`(${catClauses.join(" OR ")})`);
    }

    // Gender filter
    const genders = parseMultiParam(gender).map((g) => g.toUpperCase());

    if (genders.length > 0) {
      const genderClauses = [];

      if (genders.some((g) => ["M", "MEN"].includes(g))) {
        genderClauses.push(`UPPER(TRIM(p.gender)) IN ('M', 'MEN')`);
      }

      if (genders.some((g) => ["W", "WOMEN"].includes(g))) {
        genderClauses.push(`UPPER(TRIM(p.gender)) IN ('W', 'WOMEN')`);
      }

      if (genders.some((g) => ["M/W", "UNISEX", "U"].includes(g))) {
        genderClauses.push(`UPPER(TRIM(p.gender)) IN ('M/W', 'UNISEX', 'U')`);
      }

      if (genderClauses.length > 0) {
        conditions.push(`(${genderClauses.join(" OR ")})`);
      }
    }

    // Season / Weather filter
    const seasons = parseMultiParam(weather).map((w) => w.toLowerCase());

    if (seasons.length > 0) {
      const seasonClauses = [];

      if (seasons.includes("summer")) {
        seasonClauses.push(
          `(p.weather ILIKE '%summer%' OR p.weather ILIKE '%summeer%' OR p.weather ILIKE '%all season%')`
        );
      }

      if (seasons.includes("winter")) {
        seasonClauses.push(
          `(p.weather ILIKE '%winter%' OR p.weather ILIKE '%all season%')`
        );
      }

      seasons.forEach((s) => {
        if (s !== "summer" && s !== "winter") {
          values.push(`%${s}%`);
          seasonClauses.push(`p.weather ILIKE $${values.length}`);
        }
      });

      if (seasonClauses.length > 0) {
        conditions.push(`(${seasonClauses.join(" OR ")})`);
      }
    }

    // Type filter (EDP, EDT, Parfum, etc.)
    if (type && type.trim() !== "") {
      values.push(`%${type.trim()}%`);
      conditions.push(`p.type ILIKE $${values.length}`);
    }

    const whereClause =
      conditions.length > 0
        ? `WHERE ${conditions.join(" AND ")}`
        : "";

    let limitClause = "";
    const parsedLimit = parseInt(limit, 10);

    if (!hasSearch && !isNaN(parsedLimit) && parsedLimit > 0) {
      values.push(parsedLimit);
      limitClause = `LIMIT $${values.length}`;
    }

    // Product query with average rating and review count
    const query = `
      SELECT
        p.*,

        COALESCE(
          (
            SELECT ROUND(AVG(pr.rating)::numeric, 1)
            FROM product_reviews pr
            WHERE pr.product_id = p.id
          ), 0
        ) AS average_rating,

        (
          SELECT COUNT(*)::integer
          FROM product_reviews pr
          WHERE pr.product_id = p.id
        ) AS review_count,

        COALESCE(
          json_agg(
            json_build_object(
              'id', pv.id,
              'size_ml', pv.size_ml,
              'variant_type', COALESCE(pv.variant_type, 'sample'),
              'price', pv.price,
              'stock', pv.stock,
              'active', pv.active
            )
            ORDER BY
              CASE COALESCE(pv.variant_type, 'sample')
                WHEN 'official_sample' THEN 1
                WHEN 'sample' THEN 2
                WHEN 'travel_spray' THEN 3
                WHEN 'full_bottle' THEN 4
                ELSE 5
              END,
              pv.size_ml
          ) FILTER (WHERE pv.id IS NOT NULL),
          '[]'::json
        ) AS variants

      FROM products p

      LEFT JOIN product_variants pv
        ON p.id = pv.product_id

      ${whereClause}

      GROUP BY p.id

      ${orderByClause}

      ${limitClause}
    `;

    // Fast-path: if only search (+ optional limit) is passed and cache is warm, rank directly in memory
    if (
      hasSearch &&
      !category &&
      !gender &&
      !weather &&
      !type &&
      allProductsCache &&
      Date.now() - allProductsCacheTime < CACHE_LIFETIME_MS
    ) {
      const ranked = rankProductsBySearch(
        allProductsCache,
        searchTrimmed,
        !isNaN(parsedLimit) && parsedLimit > 0 ? parsedLimit : 0
      );
      return res.json(ranked);
    }

    const result = await pool.query(query, values);

    if (isDefaultCatalog || (hasSearch && !category && !gender && !weather && !type)) {
      allProductsCache = result.rows;
      allProductsCacheTime = Date.now();
    }

    if (hasSearch) {
      const ranked = rankProductsBySearch(
        result.rows,
        searchTrimmed,
        !isNaN(parsedLimit) && parsedLimit > 0 ? parsedLimit : 0
      );
      return res.json(ranked);
    }

    res.json(result.rows);
  } catch (error) {
    console.error("Error fetching products:", error);

    res.status(500).json({
      message: "Failed to fetch products",
      error: error.message,
    });
  }
};

// GET RETAIL PACKS (Active non-archived products with active 100ml Full Bottle variant)
export const getRetailPacks = async (req, res) => {
  try {
    const values = [];
    let limitClause = "";
    const parsedLimit = parseInt(req.query.limit, 10);
    if (!isNaN(parsedLimit) && parsedLimit > 0) {
      values.push(parsedLimit);
      limitClause = `LIMIT $${values.length}`;
    }

    const query = `
      SELECT
        p.*,
        COALESCE(
          (
            SELECT ROUND(AVG(pr.rating)::numeric, 1)
            FROM product_reviews pr
            WHERE pr.product_id = p.id
          ), 0
        ) AS average_rating,
        (
          SELECT COUNT(*)::integer
          FROM product_reviews pr
          WHERE pr.product_id = p.id
        ) AS review_count,
        json_agg(
          json_build_object(
            'id', pv.id,
            'size_ml', pv.size_ml,
            'variant_type', pv.variant_type,
            'price', pv.price,
            'stock', pv.stock,
            'active', pv.active
          )
          ORDER BY pv.price ASC, pv.id ASC
        ) AS variants
      FROM products p
      INNER JOIN product_variants pv
        ON p.id = pv.product_id
       AND pv.variant_type = 'full_bottle'
       AND pv.size_ml = 100
       AND pv.active IS NOT FALSE
      WHERE COALESCE(p.is_archived, false) = false
        AND p.image_url IS NOT NULL
        AND TRIM(p.image_url) != ''
      GROUP BY p.id
      ORDER BY p.name ASC
      ${limitClause}
    `;

    const result = await pool.query(query, values);
    res.json(result.rows);
  } catch (error) {
    console.error("Error fetching retail packs:", error);
    res.status(500).json({
      message: "Failed to fetch retail packs",
      error: error.message,
    });
  }
};

// GET SINGLE PRODUCT BY ID
export const getProductById = async (req, res) => {
  try {
    const { id } = req.params;

    const numericId = parseInt(id, 10);

    if (
      !Number.isInteger(numericId) ||
      numericId <= 0 ||
      !/^\d+$/.test(String(id).trim())
    ) {
      return res.status(404).json({
        message: "Product not found",
      });
    }

    const result = await pool.query(
      `
      SELECT
        p.*,

        COALESCE(
          (
            SELECT ROUND(AVG(pr.rating)::numeric, 1)
            FROM product_reviews pr
            WHERE pr.product_id = p.id
          ), 0
        ) AS average_rating,

        (
          SELECT COUNT(*)::integer
          FROM product_reviews pr
          WHERE pr.product_id = p.id
        ) AS review_count,

        COALESCE(
          json_agg(
            json_build_object(
              'id', pv.id,
              'size_ml', pv.size_ml,
              'variant_type', COALESCE(pv.variant_type, 'sample'),
              'price', pv.price,
              'stock', pv.stock,
              'active', pv.active
            )
            ORDER BY
              CASE COALESCE(pv.variant_type, 'sample')
                WHEN 'official_sample' THEN 1
                WHEN 'sample' THEN 2
                WHEN 'travel_spray' THEN 3
                WHEN 'full_bottle' THEN 4
                ELSE 5
              END,
              pv.size_ml
          ) FILTER (WHERE pv.id IS NOT NULL),
          '[]'::json
        ) AS variants

      FROM products p

      LEFT JOIN product_variants pv
        ON p.id = pv.product_id

      WHERE p.id = $1
        AND COALESCE(p.is_archived, false) = false

      GROUP BY p.id
      `,
      [numericId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Product not found",
      });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error("Error fetching product:", error);

    res.status(500).json({
      message: "Failed to fetch product",
      error: error.message,
    });
  }
};

// REGISTER CUSTOMER RESTOCK NOTIFICATION (Variant-Specific Email Alert)
export const requestStockNotification = async (req, res) => {
  try {
    await ensureStockNotificationsSchema();

    const { productId, variantId, email, contactInfo } = req.body || {};
    const rawEmail = email ?? contactInfo;
    const cleanEmail = normalizeNotificationEmail(rawEmail);

    if (!isValidNotificationEmail(cleanEmail)) {
      return res.status(400).json({
        message: "Please enter a valid email address.",
      });
    }

    const parsedProductId = Number(productId);
    const parsedVariantId = Number(variantId);

    if (!Number.isInteger(parsedProductId) || parsedProductId <= 0) {
      return res.status(400).json({ message: "A valid product ID is required." });
    }

    if (!Number.isInteger(parsedVariantId) || parsedVariantId <= 0) {
      return res.status(400).json({ message: "Please select a specific size variant." });
    }

    // Verify product and exact variant exist together and fetch authoritative metadata
    const metaRes = await pool.query(
      `SELECT pv.id AS variant_id, pv.product_id, pv.size_ml, pv.variant_type, pv.stock,
              p.name AS product_name, p.image_url
       FROM product_variants pv
       JOIN products p ON p.id = pv.product_id
       WHERE pv.id = $1 AND pv.product_id = $2`,
      [parsedVariantId, parsedProductId]
    );

    if (metaRes.rows.length === 0) {
      return res.status(404).json({ message: "Selected fragrance size was not found." });
    }

    const meta = metaRes.rows[0];
    const variantLabel = formatVariantLabel(meta.size_ml, meta.variant_type);

    if (Number(meta.stock ?? 0) > 0) {
      return res.status(400).json({
        message: `${meta.product_name} ${variantLabel} is already in stock! You can add it to your bag right now.`,
      });
    }

    const existingRes = await pool.query(
      `SELECT id, status FROM stock_notifications
       WHERE LOWER(contact_info) = LOWER($1)
         AND product_id = $2
         AND variant_id = $3
         AND status = 'Pending'
       LIMIT 1`,
      [cleanEmail, parsedProductId, parsedVariantId]
    );

    if (existingRes.rows.length > 0) {
      return res.status(200).json({
        alreadySubscribed: true,
        message: `You're already subscribed for ${meta.product_name} ${variantLabel}. We'll email you when it's back in stock.`,
        notification: existingRes.rows[0],
      });
    }

    const result = await pool.query(
      `INSERT INTO stock_notifications
        (product_id, variant_id, product_name, size_ml, variant_type, contact_info, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'Pending')
       RETURNING id, product_id, variant_id, product_name, size_ml, variant_type, status, created_at`,
      [
        parsedProductId,
        parsedVariantId,
        String(meta.product_name).trim().slice(0, 160),
        Number(meta.size_ml),
        meta.variant_type || "sample",
        cleanEmail,
      ]
    );

    const savedNotification = result.rows[0];
    console.info("[RestockNotify] Subscription created", {
      notificationId: savedNotification.id,
      productId: parsedProductId,
      variantId: parsedVariantId,
      variantLabel,
    });

    // Send immediate confirmation email (separate from the future back-in-stock alert)
    const emailResult = await sendSubscriptionConfirmationEmail({
      productId: parsedProductId,
      productName: meta.product_name,
      sizeMl: meta.size_ml,
      variantType: meta.variant_type,
      email: cleanEmail,
      imageUrl: meta.image_url,
    });

    return res.status(201).json({
      message: emailResult.accepted
        ? `Subscription saved and confirmation email sent. We'll alert you as soon as ${meta.product_name} ${variantLabel} is back in stock.`
        : `Subscription saved for ${meta.product_name} ${variantLabel}, but we couldn't send the confirmation email right now. You are still on the restock alert list.`,
      confirmationEmailSent: emailResult.accepted,
      emailMessageId: emailResult.messageId,
      confirmationEmailError: emailResult.accepted ? undefined : emailResult.error,
      notification: savedNotification,
    });
  } catch (error) {
    if (error?.code === "23505") {
      return res.status(200).json({
        alreadySubscribed: true,
        message: "You're already subscribed for this fragrance size. We'll email you when it's back in stock.",
      });
    }
    console.error("Error creating stock notification:", error);

    return res.status(500).json({
      message: "Failed to register restock notification.",
    });
  }
};