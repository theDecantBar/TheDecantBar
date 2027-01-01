import pool from "../config/db.js";

const SETTING_KEY = "discovery_sets_status";
const VALID_STATUSES = new Set(["active", "coming_soon"]);
const CACHE_TTL_MS = 10_000;

let schemaReadyPromise = null;
let cachedStatus = null;
let cachedAt = 0;

export function invalidateDiscoverySetsStatusCache() {
  cachedStatus = null;
  cachedAt = 0;
}

export async function ensureDiscoverySetsStatusTable() {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS store_feature_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
      // Default to 'coming_soon' only if not already configured (never overwrites admin toggle)
      await pool.query(
        `INSERT INTO store_feature_settings (key, value)
         VALUES ($1, 'coming_soon')
         ON CONFLICT (key) DO NOTHING`,
        [SETTING_KEY]
      );
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

export async function getDiscoverySetsStatus({ bypassCache = false } = {}) {
  if (!bypassCache && cachedStatus && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cachedStatus;
  }

  try {
    await ensureDiscoverySetsStatusTable();
    const res = await pool.query(
      "SELECT value FROM store_feature_settings WHERE key = $1 LIMIT 1",
      [SETTING_KEY]
    );
    const raw = String(res.rows[0]?.value || "coming_soon").toLowerCase().trim();
    const status = VALID_STATUSES.has(raw) ? raw : "coming_soon";
    cachedStatus = status;
    cachedAt = Date.now();
    return status;
  } catch (err) {
    console.warn("[DiscoverySetsStatus] Falling back to coming_soon:", err.message);
    return "coming_soon";
  }
}

export async function setDiscoverySetsStatus(nextStatus) {
  const normalized = String(nextStatus || "").toLowerCase().trim();
  if (!VALID_STATUSES.has(normalized)) {
    const err = new Error("Invalid status. Allowed values: 'active' or 'coming_soon'.");
    err.status = 400;
    throw err;
  }

  await ensureDiscoverySetsStatusTable();
  await pool.query(
    `INSERT INTO store_feature_settings (key, value, updated_at)
     VALUES ($1, $2, CURRENT_TIMESTAMP)
     ON CONFLICT (key) DO UPDATE
     SET value = EXCLUDED.value, updated_at = CURRENT_TIMESTAMP`,
    [SETTING_KEY, normalized]
  );

  cachedStatus = normalized;
  cachedAt = Date.now();
  return normalized;
}
