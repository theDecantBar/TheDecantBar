import pool from "../config/db.js";
import { ensureStockNotificationsSchema } from "../services/restockNotificationService.js";

async function migrate() {
  try {
    await ensureStockNotificationsSchema();
    console.log("stock_notifications schema migrated successfully.");
  } catch (err) {
    console.error("stock_notifications migration failed:", err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

migrate();
