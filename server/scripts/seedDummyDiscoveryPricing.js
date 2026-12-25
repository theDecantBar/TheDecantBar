import pool from "../config/db.js";

/**
 * Temporary testing/dummy size & pricing seeder for ALL existing Discovery Sets.
 * - Configures 2ml, 5ml, and 10ml for every selection quantity on every set.
 * - Idempotent: zero duplicate discovery_set_sizes or discovery_set_pricing rows.
 * - Does NOT alter set names, descriptions, images, or perfume lineups.
 *
 * Run with: node server/scripts/seedDummyDiscoveryPricing.js
 */

const DUMMY_SIZES = [2, 5, 10];

const PRICE_TABLE = {
  3: { 2: 800, 5: 1100, 10: 1500 },
  4: { 2: 1000, 5: 1300, 10: 1700 },
  5: { 2: 1200, 5: 1500, 10: 2000 },
  6: { 2: 1400, 5: 1750, 10: 2300 },
  7: { 2: 1550, 5: 1900, 10: 2500 },
  8: { 2: 1700, 5: 2100, 10: 2800 },
  all: { 2: 1800, 5: 2300, 10: 3000 },
};

function getPriceRow(effectiveCount) {
  if (PRICE_TABLE[effectiveCount]) return PRICE_TABLE[effectiveCount];
  return PRICE_TABLE.all;
}

async function run() {
  const client = await pool.connect();
  const report = [];

  try {
    await client.query("BEGIN");

    const setsRes = await client.query(`
      SELECT ds.id, ds.name, ds.slug,
             (SELECT COUNT(*)::int FROM discovery_set_products dsp WHERE dsp.discovery_set_id = ds.id) AS product_count
      FROM discovery_sets ds
      ORDER BY ds.display_order ASC, ds.id ASC
    `);

    for (const set of setsRes.rows) {
      let optsRes = await client.query(
        `SELECT id, option_key, label, required_count, is_all
         FROM discovery_set_options
         WHERE discovery_set_id = $1 AND is_active = true
         ORDER BY display_order ASC, id ASC`,
        [set.id]
      );

      let addedFallbackAll = false;
      if (optsRes.rows.length === 0) {
        // Set had no selection options configured yet (admin-configurable sets);
        // add an 'all' option so temporary 2ml/5ml/10ml testing prices can be selected.
        const insOpt = await client.query(
          `INSERT INTO discovery_set_options
             (discovery_set_id, option_key, label, required_count, is_all, is_active, display_order)
           VALUES ($1, 'all', 'All Perfumes', NULL, true, true, 0)
           ON CONFLICT (discovery_set_id, option_key) DO UPDATE SET is_active = true
           RETURNING id, option_key, label, required_count, is_all`,
          [set.id]
        );
        optsRes = { rows: insOpt.rows };
        addedFallbackAll = true;
      }

      // Ensure 2ml, 5ml, 10ml sizes exist for this set (no duplicates)
      const sizeIdByVol = new Map();
      for (let i = 0; i < DUMMY_SIZES.length; i++) {
        const vol = DUMMY_SIZES[i];
        const sizeRow = (
          await client.query(
            `INSERT INTO discovery_set_sizes (discovery_set_id, volume_ml, label, is_active, display_order)
             VALUES ($1, $2, $3, true, $4)
             ON CONFLICT (discovery_set_id, volume_ml)
             DO UPDATE SET is_active = true
             RETURNING id`,
            [set.id, vol, `${vol}ml`, i]
          )
        ).rows[0];
        sizeIdByVol.set(vol, sizeRow.id);
      }

      const configuredOptions = [];
      for (const opt of optsRes.rows) {
        const effectiveCount = opt.is_all ? Number(set.product_count) : Number(opt.required_count);
        const priceRow = getPriceRow(effectiveCount);
        const prices = {};

        for (const vol of DUMMY_SIZES) {
          const sizeId = sizeIdByVol.get(vol);
          const price = priceRow[vol];
          await client.query(
            `INSERT INTO discovery_set_pricing (discovery_set_id, option_id, size_id, price, is_active, updated_at)
             VALUES ($1, $2, $3, $4, true, NOW())
             ON CONFLICT (discovery_set_id, option_id, size_id)
             DO UPDATE SET price = EXCLUDED.price, is_active = true, updated_at = NOW()`,
            [set.id, opt.id, sizeId, price]
          );
          prices[`${vol}ml`] = price;
        }

        configuredOptions.push({
          option: opt.label,
          count: effectiveCount,
          prices,
        });
      }

      report.push({
        setId: set.id,
        name: set.name,
        slug: set.slug,
        productCount: set.product_count,
        addedFallbackAll,
        configuredOptions,
      });
    }

    await client.query("COMMIT");
    console.log("DUMMY_PRICING_SEED_COMPLETE");
    console.log(JSON.stringify(report, null, 2));
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("DUMMY_PRICING_SEED_FAILED:", err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

run();
