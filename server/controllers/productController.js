console.log("PRODUCT CONTROLLER FILE LOADED");

import pool from "../config/db.js";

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

    // Search query by product name, brand, or category
    let orderByClause = "ORDER BY p.created_at DESC";

    if (search && search.trim() !== "") {
      const searchTrimmed = search.trim();
      const words = searchTrimmed.split(/\s+/).filter(Boolean);

      words.forEach((word) => {
        values.push(`%${word}%`);
        const idx = values.length;

        conditions.push(`(
          p.name ILIKE $${idx}
          OR p.brand ILIKE $${idx}
          OR p.category ILIKE $${idx}
          OR CONCAT(COALESCE(p.brand, ''), ' ', COALESCE(p.name, '')) ILIKE $${idx}
        )`);
      });

      values.push(`${searchTrimmed}%`);
      const prefixIdx = values.length;

      values.push(`%${searchTrimmed}%`);
      const fullIdx = values.length;

      orderByClause = `ORDER BY
        CASE
          WHEN p.name ILIKE $${prefixIdx} THEN 1
          WHEN p.brand ILIKE $${prefixIdx} THEN 2
          WHEN CONCAT(COALESCE(p.brand, ''), ' ', COALESCE(p.name, '')) ILIKE $${prefixIdx} THEN 3
          WHEN p.name ILIKE $${fullIdx} THEN 4
          WHEN p.brand ILIKE $${fullIdx} THEN 5
          ELSE 6
        END,
        p.name ASC`;
    }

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

    if (!isNaN(parsedLimit) && parsedLimit > 0) {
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

    const result = await pool.query(query, values);

    if (isDefaultCatalog) {
      allProductsCache = result.rows;
      allProductsCacheTime = Date.now();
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

// REGISTER CUSTOMER RESTOCK NOTIFICATION
export const requestStockNotification = async (req, res) => {
  try {
    let { productId, variantId, productName, sizeMl, contactInfo } = req.body;

    if (!contactInfo || !String(contactInfo).trim()) {
      return res.status(400).json({
        message: "Please provide an email or WhatsApp number.",
      });
    }

    const cleanContactInfo = String(contactInfo).trim();
    if (cleanContactInfo.length > 120) {
      return res.status(400).json({
        message: "Contact information must be 120 characters or fewer.",
      });
    }

    const parsedProductId = productId ? Number(productId) : null;
    if (productId && (!Number.isInteger(parsedProductId) || parsedProductId <= 0)) {
      return res.status(400).json({ message: "Invalid product ID." });
    }

    const parsedVariantId = variantId ? Number(variantId) : null;
    if (variantId && (!Number.isInteger(parsedVariantId) || parsedVariantId <= 0)) {
      return res.status(400).json({ message: "Invalid variant ID." });
    }

    if (!productName && parsedProductId) {
      const pRes = await pool.query(
        "SELECT name FROM products WHERE id = $1",
        [parsedProductId]
      );

      if (pRes.rows.length > 0) {
        productName = pRes.rows[0].name;
      }
    }

    if (!sizeMl && parsedVariantId) {
      const vRes = await pool.query(
        "SELECT size_ml FROM product_variants WHERE id = $1",
        [parsedVariantId]
      );

      if (vRes.rows.length > 0) {
        sizeMl = vRes.rows[0].size_ml;
      }
    }

    const existingRes = await pool.query(
      `SELECT id FROM stock_notifications
       WHERE LOWER(contact_info) = LOWER($1)
         AND product_id IS NOT DISTINCT FROM $2
         AND variant_id IS NOT DISTINCT FROM $3
       LIMIT 1`,
      [cleanContactInfo, parsedProductId, parsedVariantId]
    );

    if (existingRes.rows.length > 0) {
      return res.status(200).json({
        alreadySubscribed: true,
        message: "You're already on the restock alert list for this decant.",
        notification: existingRes.rows[0],
      });
    }

    const result = await pool.query(
      `INSERT INTO stock_notifications
        (product_id, variant_id, product_name, size_ml, contact_info)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [
        parsedProductId,
        parsedVariantId,
        productName ? String(productName).trim().slice(0, 120) : null,
        sizeMl ? Number(sizeMl) : null,
        cleanContactInfo,
      ]
    );

    res.status(201).json({
      message:
        "Notification registered! We'll alert you the moment this perfume is back in stock.",
      notification: result.rows[0],
    });
  } catch (error) {
    console.error("Error creating stock notification:", error);

    res.status(500).json({
      message: "Failed to register restock notification.",
    });
  }
};