import pool from "../config/db.js";
import { invalidateProductCache } from "../controllers/productController.js";

/**
 * Idempotent Discovery Sets population script.
 * - Ensures is_placeholder column exists on products.
 * - Reuses ALL 37 existing verified products (never overwrites existing data).
 * - Creates ONLY the 5 genuinely missing products marked is_placeholder = true
 *   with temporary testing descriptions, INR prices, variants, notes pyramid, and placeholder studio images.
 * - Links all 45 Discovery Set assignments across all 8 sets in exact display order.
 *
 * Run with: node server/scripts/seedDiscoverySets.js
 */

const MISSING_PLACEHOLDER_PRODUCTS = [
  {
    name: "Mykonos Bonfire Vanilla",
    brand: "Mykonos",
    description:
      "[PLACEHOLDER] Warm toasted vanilla and smoky woods layered over comforting amber — temporary testing profile awaiting final brand verification.",
    image_url: "/images/perfumes/mykonos-bonfire-vanilla-placeholder.jpg",
    category: "Niche",
    gender: "Unisex",
    weather: "Winter",
    type: "EDP",
    full_bottle_price: 3999,
    top_notes: ["Smoked Bergamot", "Pink Pepper", "Warm Spices"],
    middle_notes: ["Toasted Vanilla", "Roasted Chestnut", "Guaiac Wood"],
    base_notes: ["Amberwood", "Benzoin", "Sandalwood", "Musk"],
    accords: [
      { name: "Vanilla", weight: 90, color: "#c49e49" },
      { name: "Smoky", weight: 75, color: "#4a4a4e" },
      { name: "Woody", weight: 70, color: "#6e4f32" },
      { name: "Amber", weight: 65, color: "#b85428" },
    ],
    vibe: "Cozy Smoky Vanilla",
    longevity: "8 – 10 Hours",
    projection: "Strong & Enveloping",
    when_to_wear: { winter: 95, fall: 85, spring: 40, summer: 15, day: 35, night: 90 },
    variants: [
      { variant_type: "sample", size_ml: 2, price: 249, stock: 25 },
      { variant_type: "sample", size_ml: 5, price: 499, stock: 20 },
      { variant_type: "travel_spray", size_ml: 10, price: 899, stock: 15 },
    ],
  },
  {
    name: "Mykonos Conquer",
    brand: "Mykonos",
    description:
      "[PLACEHOLDER] Crisp citrus and aromatic herbs over sleek dark woods and amber — temporary testing profile awaiting final brand verification.",
    image_url: "/images/perfumes/mykonos-conquer-placeholder.jpg",
    category: "Niche",
    gender: "Men",
    weather: "All-Season",
    type: "EDP",
    full_bottle_price: 4299,
    top_notes: ["Bergamot", "Black Pepper", "Cardamom"],
    middle_notes: ["Lavender", "Clary Sage", "Cedarleaf"],
    base_notes: ["Vetiver", "Patchouli", "Dark Amber", "Oakmoss"],
    accords: [
      { name: "Woody", weight: 85, color: "#6e4f32" },
      { name: "Aromatic", weight: 80, color: "#2d6a4f" },
      { name: "Spicy", weight: 70, color: "#8B4513" },
      { name: "Amber", weight: 60, color: "#b85428" },
    ],
    vibe: "Bold Aromatic Woods",
    longevity: "6 – 8 Hours",
    projection: "Good Sillage",
    when_to_wear: { winter: 70, fall: 80, spring: 75, summer: 60, day: 70, night: 85 },
    variants: [
      { variant_type: "sample", size_ml: 2, price: 249, stock: 25 },
      { variant_type: "sample", size_ml: 5, price: 549, stock: 20 },
      { variant_type: "travel_spray", size_ml: 10, price: 949, stock: 15 },
    ],
  },
  {
    name: "Jean Paul Gaultier Le Male Elixir",
    brand: "Jean Paul Gaultier",
    description:
      "[PLACEHOLDER] Rich honeyed lavender, warm tonka bean, and sweet tobacco-vanilla — temporary testing profile awaiting final brand verification.",
    image_url: "/images/perfumes/jpg-le-male-elixir-placeholder.jpg",
    category: "Designer",
    gender: "Men",
    weather: "Winter",
    type: "Parfum",
    full_bottle_price: 9499,
    top_notes: ["Lavender", "Mint"],
    middle_notes: ["Vanilla", "Benzoin"],
    base_notes: ["Honey", "Tonka Bean", "Tobacco"],
    accords: [
      { name: "Vanilla", weight: 95, color: "#c49e49" },
      { name: "Sweet", weight: 88, color: "#d9822b" },
      { name: "Amber", weight: 80, color: "#b85428" },
      { name: "Aromatic", weight: 68, color: "#2d6a4f" },
    ],
    vibe: "Opulent Honey Vanilla",
    longevity: "10 – 13 Hours",
    projection: "Strong & Enveloping",
    when_to_wear: { winter: 95, fall: 90, spring: 40, summer: 15, day: 30, night: 95 },
    variants: [
      { variant_type: "sample", size_ml: 2, price: 349, stock: 25 },
      { variant_type: "sample", size_ml: 5, price: 799, stock: 20 },
      { variant_type: "travel_spray", size_ml: 10, price: 1499, stock: 15 },
    ],
  },
  {
    name: "Jean Paul Gaultier Le Beau Le Parfum",
    brand: "Jean Paul Gaultier",
    description:
      "[PLACEHOLDER] Lush coconut wood, juicy pineapple, and sensual amber-tonka — temporary testing profile awaiting final brand verification.",
    image_url: "/images/perfumes/jpg-le-beau-le-parfum-placeholder.jpg",
    category: "Designer",
    gender: "Men",
    weather: "All-Season",
    type: "EDP",
    full_bottle_price: 8999,
    top_notes: ["Pineapple", "Iris", "Cypress", "Ginger"],
    middle_notes: ["Coconut", "Woody Notes"],
    base_notes: ["Tonka Bean", "Sandalwood", "Amber", "Ambergris"],
    accords: [
      { name: "Coconut", weight: 90, color: "#c49e49" },
      { name: "Sweet", weight: 82, color: "#d9822b" },
      { name: "Woody", weight: 76, color: "#6e4f32" },
      { name: "Tropical", weight: 70, color: "#2d6a4f" },
    ],
    vibe: "Creamy Tropical Woods",
    longevity: "8 – 10 Hours",
    projection: "Good Sillage",
    when_to_wear: { winter: 55, fall: 70, spring: 85, summer: 80, day: 65, night: 85 },
    variants: [
      { variant_type: "sample", size_ml: 2, price: 329, stock: 25 },
      { variant_type: "sample", size_ml: 5, price: 749, stock: 20 },
      { variant_type: "travel_spray", size_ml: 10, price: 1399, stock: 15 },
    ],
  },
  {
    name: "Jean Paul Gaultier Le Beau Paradise Garden",
    brand: "Jean Paul Gaultier",
    description:
      "[PLACEHOLDER] Vibrant green water notes, crisp mint, and creamy coconut-sandalwood — temporary testing profile awaiting final brand verification.",
    image_url: "/images/perfumes/jpg-le-beau-paradise-garden-placeholder.jpg",
    category: "Designer",
    gender: "Men",
    weather: "Summer",
    type: "EDP",
    full_bottle_price: 9199,
    top_notes: ["Green Notes", "Watery Notes", "Mint", "Ginger"],
    middle_notes: ["Coconut", "Fig", "Salt"],
    base_notes: ["Tonka Bean", "Sandalwood"],
    accords: [
      { name: "Green", weight: 88, color: "#2d6a4f" },
      { name: "Aquatic", weight: 82, color: "#3d6b8f" },
      { name: "Coconut", weight: 78, color: "#c49e49" },
      { name: "Fresh", weight: 74, color: "#4f7942" },
    ],
    vibe: "Fresh Tropical Paradise",
    longevity: "6 – 8 Hours",
    projection: "Good Sillage",
    when_to_wear: { winter: 25, fall: 45, spring: 85, summer: 95, day: 90, night: 60 },
    variants: [
      { variant_type: "sample", size_ml: 2, price: 329, stock: 25 },
      { variant_type: "sample", size_ml: 5, price: 749, stock: 20 },
      { variant_type: "travel_spray", size_ml: 10, price: 1399, stock: 15 },
    ],
  },
];

// Exact Discovery Set configurations & ordered product assignments (37 existing IDs + 5 placeholder names)
const DISCOVERY_SET_DEFINITIONS = [
  {
    slug: "rayhaan-set",
    name: "Rayhaan Set",
    description: "Curated lineup of signature Rayhaan fragrances. Select 5, 6, or all 8 perfumes.",
    selection_type: "multiple",
    allowed_quantities: [5, 6, "all"],
    display_order: 1,
    products: [
      { id: 329 }, // Rahyaan Aquatica
      { id: 328 }, // Rahyaan Elixer
      { id: 327 }, // Rahyaan Obsedian
      { id: 325 }, // Rahyaan Pacific
      { id: 324 }, // Rahyaan vantage
      { id: 322 }, // Rayhaan Azul (shared with Middle Eastern Summer Set)
      { id: 320 }, // Rayhaan crimson
      { id: 318 }, // Rayhaan lion
    ],
  },
  {
    slug: "hawas-set",
    name: "Hawas Set",
    description: "Explore the complete Rasasi Hawas collection. Select 5, 6, or all 8 perfumes.",
    selection_type: "multiple",
    allowed_quantities: [5, 6, "all"],
    display_order: 2,
    products: [
      { id: 80 }, // Rasasi Hawas Black
      { id: 77 }, // Rasasi Hawas Elixir
      { id: 76 }, // Rasasi Hawas for Him
      { id: 74 }, // Rasasi Hawas Ice (shared with Middle Eastern Summer Set)
      { id: 82 }, // Rasasi Hawas Cobra
      { id: 75 }, // Rasasi Hawas Tropical
      { id: 78 }, // Rasasi Hawas Fire
      { id: 79 }, // Rasasi Hawas Verde
    ],
  },
  {
    slug: "mykonos-set",
    name: "Mykonos Set",
    description: "A curated edit from Mykonos. Configure selection rules and pricing from Admin.",
    selection_type: "multiple",
    allowed_quantities: [],
    display_order: 3,
    products: [
      { name: "Mykonos Bonfire Vanilla" },
      { id: 334 }, // Mykonos Cafe drops
      { name: "Mykonos Conquer" },
      { id: 333 }, // Mykonos inception
      { id: 332 }, // Mykonos Pink Beach
      { id: 331 }, // Mykonos reflaction
    ],
  },
  {
    slug: "khamrah-set",
    name: "Khamrah Set",
    description: "The decadent Lattafa Khamrah trio presented as a fixed 3-piece discovery set.",
    selection_type: "fixed",
    allowed_quantities: [3],
    display_order: 4,
    products: [
      { id: 83 },  // Lattafa Khamrah Qahwa
      { id: 341 }, // Lattafa Khamrah Waha (shared with Middle Eastern Summer Set)
      { id: 335 }, // Lattafa Khamrah Dukhan
    ],
  },
  {
    slug: "afnan-9pm-set",
    name: "Afnan 9PM Set",
    description: "Evening icons from the Afnan 9PM family. Select any 5 or all 5 fragrances.",
    selection_type: "multiple",
    allowed_quantities: [5, "all"],
    display_order: 5,
    products: [
      { id: 87 }, // Afnan 9 PM
      { id: 90 }, // Afnan 9 AM Dive
      { id: 88 }, // Afnan 9 PM Elixir
      { id: 89 }, // Afnan 9 PM Night Out
      { id: 91 }, // Afnan 9 PM Rebel
    ],
  },
  {
    slug: "ajmal-all-chapters",
    name: "Ajmal All Chapters",
    description: "A journey across Ajmal Chapters 1, 2, 4, and 5. Configure rules and pricing from Admin.",
    selection_type: "multiple",
    allowed_quantities: [],
    display_order: 6,
    products: [
      { id: 323 }, // Ajmal Chapter-1
      { id: 326 }, // Ajmal Chapter 2
      { id: 337 }, // Ajmal Chapter 4
      { id: 338 }, // Ajmal Chapter 5
    ],
  },
  {
    slug: "middle-eastern-summer-set",
    name: "Middle Eastern Summer Set",
    description: "Fresh, radiant Middle Eastern scents tailored for warm weather.",
    selection_type: "multiple",
    allowed_quantities: [],
    display_order: 7,
    products: [
      { id: 70 },  // Armaf Club de Nuit Intense Man Pure Parfum
      { id: 74 },  // Rasasi Hawas Ice (shared)
      { id: 341 }, // Lattafa Khamrah Waha (shared)
      { id: 322 }, // Rayhaan Azul (shared)
      { id: 66 },  // French Avenue Vulcan Feu (clean verified record)
      { id: 348 }, // French avenue aether
      { id: 342 }, // Lattafa Art of universe
    ],
  },
  {
    slug: "jpg-set",
    name: "JPG Set",
    description: "Four iconic Jean Paul Gaultier creations curated as a fixed 4-piece set.",
    selection_type: "fixed",
    allowed_quantities: [4],
    display_order: 8,
    products: [
      { name: "Jean Paul Gaultier Le Male Elixir" },
      { name: "Jean Paul Gaultier Le Beau Le Parfum" },
      { id: 305 }, // Jean Paul Gaultier Le Male Le Parfum (existing)
      { name: "Jean Paul Gaultier Le Beau Paradise Garden" },
    ],
  },
];

async function run() {
  const client = await pool.connect();
  const createdProducts = [];
  const reusedProductIds = new Set();

  try {
    await client.query("BEGIN");

    // 1. Ensure is_placeholder column exists
    await client.query(`
      ALTER TABLE public.products
        ADD COLUMN IF NOT EXISTS is_placeholder BOOLEAN NOT NULL DEFAULT false;
      CREATE INDEX IF NOT EXISTS idx_products_is_placeholder
        ON public.products (is_placeholder) WHERE is_placeholder = true;
    `);

    // 2. Create ONLY genuinely missing products (idempotent by exact case-insensitive name match)
    const createdByName = new Map();
    for (const p of MISSING_PLACEHOLDER_PRODUCTS) {
      const existing = await client.query(
        "SELECT id, name, is_placeholder FROM products WHERE LOWER(TRIM(name)) = LOWER(TRIM($1)) LIMIT 1",
        [p.name]
      );
      if (existing.rows.length > 0) {
        createdByName.set(p.name, existing.rows[0].id);
        reusedProductIds.add(existing.rows[0].id);
        continue;
      }

      const ins = await client.query(
        `INSERT INTO products
           (name, brand, description, image_url, category, gender, weather, type, full_bottle_price,
            top_notes, middle_notes, base_notes, accords, vibe, longevity, projection, when_to_wear, is_placeholder)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16,$17::jsonb,true)
         RETURNING id, name`,
        [
          p.name,
          p.brand,
          p.description,
          p.image_url,
          p.category,
          p.gender,
          p.weather,
          p.type,
          p.full_bottle_price,
          p.top_notes,
          p.middle_notes,
          p.base_notes,
          JSON.stringify(p.accords),
          p.vibe,
          p.longevity,
          p.projection,
          JSON.stringify(p.when_to_wear),
        ]
      );
      const newProd = ins.rows[0];
      createdByName.set(p.name, newProd.id);
      createdProducts.push(newProd);

      for (const v of p.variants) {
        await client.query(
          `INSERT INTO product_variants (product_id, size_ml, variant_type, price, stock, active)
           VALUES ($1, $2, $3, $4, $5, true)
           ON CONFLICT (product_id, variant_type, size_ml) DO NOTHING`,
          [newProd.id, v.size_ml, v.variant_type, v.price, v.stock]
        );
      }
    }

    // 3. Ensure all 8 Discovery Sets exist with exact selection rules & ordered relationships
    const setReport = [];
    let totalAssignments = 0;

    for (const def of DISCOVERY_SET_DEFINITIONS) {
      await client.query(
        `INSERT INTO discovery_sets
           (name, slug, description, selection_type, allowed_quantities, pricing_configuration, is_active, display_order)
         VALUES ($1, $2, $3, $4, $5::jsonb, '{}'::jsonb, true, $6)
         ON CONFLICT (slug) DO UPDATE SET
           selection_type = EXCLUDED.selection_type,
           allowed_quantities = EXCLUDED.allowed_quantities,
           display_order = EXCLUDED.display_order,
           updated_at = NOW()`,
        [
          def.name,
          def.slug,
          def.description,
          def.selection_type,
          JSON.stringify(def.allowed_quantities),
          def.display_order,
        ]
      );

      const setRow = (
        await client.query("SELECT id FROM discovery_sets WHERE slug = $1", [def.slug])
      ).rows[0];

      // Replace only relationship rows for exact display ordering (never deletes products)
      await client.query("DELETE FROM discovery_set_products WHERE discovery_set_id = $1", [setRow.id]);

      const assigned = [];
      for (let i = 0; i < def.products.length; i++) {
        const entry = def.products[i];
        const productId = entry.id ?? createdByName.get(entry.name);
        if (!productId) {
          throw new Error(`Could not resolve product for set "${def.name}": ${JSON.stringify(entry)}`);
        }
        if (entry.id) reusedProductIds.add(entry.id);

        await client.query(
          `INSERT INTO discovery_set_products (discovery_set_id, product_id, display_order)
           VALUES ($1, $2, $3)
           ON CONFLICT (discovery_set_id, product_id) DO UPDATE SET display_order = EXCLUDED.display_order`,
          [setRow.id, productId, i]
        );
        assigned.push(productId);
        totalAssignments++;
      }

      setReport.push({
        name: def.name,
        slug: def.slug,
        setId: setRow.id,
        count: assigned.length,
        productIds: assigned,
      });
    }

    await client.query("COMMIT");
    invalidateProductCache();

    console.log("SEED_DISCOVERY_SETS_COMPLETE", {
      totalSets: setReport.length,
      totalAssignments,
      existingProductsReused: reusedProductIds.size,
      newPlaceholdersCreated: createdProducts.length,
      createdProducts,
      setReport,
    });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("SEED_DISCOVERY_SETS_FAILED:", err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

run();
