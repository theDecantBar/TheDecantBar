import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const { Pool } = pg;

const host = String(process.env.DB_HOST || "");
const port = Number(process.env.DB_PORT) || 5432;
const isSsl =
  process.env.DB_SSL === "true" ||
  process.env.DB_SSL === true ||
  host.includes("supabase");
const isSupabasePooler = host.includes("pooler.supabase.com");

// Environment-aware sizing for Supabase PostgreSQL pooler:
// - Vercel serverless containers: tiny pool (2) and short idle timeout (10s).
// - Long-running local/Node server: modest pool (6), min=0, proactive idle close (20s)
//   before NAT/pooler aborts idle TCP sockets with ECONNABORTED, plus 5m max lifetime.
const isVercel = Boolean(process.env.VERCEL);
const defaultMax = isVercel ? 2 : 6;
const maxConnections = Number(process.env.DB_MAX_CONNECTIONS) || defaultMax;
const idleTimeoutMillis = isVercel ? 10000 : isSupabasePooler ? 20000 : 30000;
const maxLifetimeSeconds = isVercel ? 60 : 300;

const TRANSIENT_SOCKET_CODES = new Set([
  "ECONNABORTED",
  "ECONNRESET",
  "ETIMEDOUT",
  "EPIPE",
  "57P01", // admin_shutdown
  "57P02", // crash_shutdown
  "57P03", // cannot_connect_now
]);

const pool = new Pool({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_NAME,
  password: process.env.DB_PASSWORD,
  port,
  ssl: isSsl ? { rejectUnauthorized: false } : false,
  min: 0,
  max: maxConnections,
  idleTimeoutMillis,
  maxLifetimeSeconds,
  connectionTimeoutMillis: 15000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 5000,
  allowExitOnIdle: true,
});

export function getPoolDiagnostics() {
  return {
    isSupabasePooler,
    isVercel,
    sslEnabled: isSsl,
    port,
    min: 0,
    max: maxConnections,
    idleTimeoutMillis,
    maxLifetimeSeconds,
    totalCount: pool.totalCount,
    idleCount: pool.idleCount,
    waitingCount: pool.waitingCount,
  };
}

// pg.Pool automatically evicts errored idle clients before emitting "error",
// so subsequent checkouts receive a fresh healthy connection.
pool.on("error", (err) => {
  const code = err?.code || "UNKNOWN";
  const isDroppedIdleSocket = TRANSIENT_SOCKET_CODES.has(code);
  const label = isDroppedIdleSocket
    ? "Idle PostgreSQL socket closed by peer/network (evicted from pool)"
    : "Unexpected error on idle PostgreSQL client";

  console.warn(label, {
    code,
    message: err?.message || String(err),
    total: pool.totalCount,
    idle: pool.idleCount,
    waiting: pool.waitingCount,
  });
});

export default pool;
