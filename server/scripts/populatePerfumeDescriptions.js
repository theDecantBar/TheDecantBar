import "dotenv/config";
import pool from "../config/db.js";
import { getPerfumeProfile } from "../../src/data/perfumeNotes.js";

/**
 * Safely populates missing/empty product descriptions in PostgreSQL `products`
 * from the verified `KNOWN_PERFUMES` catalog without overwriting existing descriptions.
 */
async function populatePerfumeDescriptions() {
  const { rows } = await pool.query(
    `SELECT id, name, brand, category, type, weather, description,
            top_notes, middle_notes, base_notes, vibe
     FROM products
     ORDER BY id`
  );

  let updated = 0;
  for (const product of rows) {
    if (product.description && product.description.trim()) continue;

    const profile = getPerfumeProfile(product.name, product.brand);
    let desc = profile?.description?.trim() || "";

    if (!desc) {
      const top = (product.top_notes?.length ? product.top_notes : profile?.topNotes || [])
        .slice(0, 2)
        .join(" and ");
      const mid = (product.middle_notes?.length ? product.middle_notes : profile?.middleNotes || [])
        .slice(0, 2)
        .join(" and ");
      const base = (product.base_notes?.length ? product.base_notes : profile?.baseNotes || [])
        .slice(0, 2)
        .join(" and ");

      if (top && base) {
        desc = `An expressive ${product.category || "luxury"} fragrance opening with ${top}${
          mid ? `, unfolding into ${mid}` : ""
        }, and settling into ${base}.`;
      } else {
        desc = `A refined ${product.category || "signature"} ${
          product.type || "Eau de Parfum"
        } decant crafted for memorable ${product.weather || "all-season"} wear.`;
      }
    }

    await pool.query(
      "UPDATE products SET description = $1 WHERE id = $2 AND (description IS NULL OR TRIM(description) = '')",
      [desc, product.id]
    );
    updated++;
  }

  console.log(`Checked ${rows.length} products; populated ${updated} missing descriptions.`);
}

populatePerfumeDescriptions()
  .catch((err) => {
    console.error("Failed to populate descriptions:", err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
