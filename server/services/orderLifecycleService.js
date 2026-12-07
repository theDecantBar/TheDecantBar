import pool from "../config/db.js";

/**
 * Return a reliable tracking URL only for known courier partners when an AWB is present.
 * Returns null if the courier is unknown so we never invent a broken link.
 */
export function getCourierTrackingUrl(courierName, trackingNumber) {
  const awb = String(trackingNumber || "").trim();
  const courier = String(courierName || "").trim().toLowerCase();
  if (!awb || !courier) return null;

  const encoded = encodeURIComponent(awb);
  if (courier.includes("delhivery")) {
    return `https://www.delhivery.com/track-v2/package/${encoded}`;
  }
  if (courier.includes("blue dart") || courier.includes("bluedart")) {
    return `https://www.bluedart.com/tracking?trackFor=0&trackNo=${encoded}`;
  }
  if (courier.includes("dtdc")) {
    return `https://www.dtdc.in/trace.asp?strCnno=${encoded}`;
  }
  if (courier.includes("india post") || courier.includes("indiapost")) {
    return `https://www.indiapost.gov.in/_layouts/15/dop.portal.tracking/trackconsignment.aspx`;
  }
  if (courier.includes("xpressbees")) {
    return `https://www.xpressbees.com/shipment/tracking?awbNo=${encoded}`;
  }
  if (courier.includes("shadowfax")) {
    return `https://tracker.shadowfax.in/#/track/${encoded}`;
  }
  if (courier.includes("shiprocket")) {
    return `https://www.shiprocket.in/shipment-tracking/?id=${encoded}`;
  }
  return null;
}

/**
 * Append an immutable activity event to `order_timeline`.
 * Gracefully ignores errors if the table hasn't been initialized in mocked tests.
 */
export async function recordOrderEvent({
  orderId,
  eventType,
  title,
  description = "",
  actorType = "system",
  actorId = null,
  metadata = {},
  client = null,
}) {
  if (!orderId || !eventType || !title) return null;
  const db = client || pool;
  try {
    const res = await db.query(
      `INSERT INTO order_timeline (order_id, event_type, title, description, actor_type, actor_id, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
       RETURNING *`,
      [
        Number(orderId),
        String(eventType).slice(0, 60),
        String(title).slice(0, 150),
        description ? String(description) : null,
        String(actorType).slice(0, 30),
        actorId ? Number(actorId) : null,
        JSON.stringify(metadata || {}),
      ]
    );
    return res.rows[0] || null;
  } catch (err) {
    console.warn("Order timeline log skipped:", err.message);
    return null;
  }
}

export async function getOrderTimeline(orderId, client = null) {
  const db = client || pool;
  try {
    const res = await db.query(
      `SELECT id, order_id, event_type, title, description, actor_type, metadata, created_at
       FROM order_timeline
       WHERE order_id = $1
       ORDER BY created_at ASC, id ASC`,
      [Number(orderId)]
    );
    return res.rows;
  } catch {
    return [];
  }
}

export async function getOrderEmailLogs(orderId, client = null) {
  const db = client || pool;
  try {
    const res = await db.query(
      `SELECT id, order_id, event_key, notification_type, recipient, subject, status,
              provider_message_id, error_message, created_at, updated_at
       FROM order_email_logs
       WHERE order_id = $1
       ORDER BY created_at DESC, id DESC`,
      [Number(orderId)]
    );
    return res.rows;
  } catch {
    return [];
  }
}
