import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pool from "../config/db.js";
import { getPrimaryAdminEmail } from "../config/adminConfig.js";
import { invalidateProductCache } from "./productController.js";
import { uploadPerfumeImage, deletePerfumeImage, uploadNoteImage } from "../services/supabaseStorage.js";
import { searchNoteImages } from "../services/noteImageSearchService.js";
import generatedNoteBatch from "../../src/data/generatedNoteBatch.json" with { type: "json" };
import { mergeGeneratedNotes } from "../../src/data/generatedNoteLibrary.js";
import {
  recordOrderEvent,
  getOrderTimeline,
  getOrderEmailLogs,
  getCourierTrackingUrl,
} from "../services/orderLifecycleService.js";
import {
  sendOrderLifecycleEmail,
  retryOrderEmailLog,
  classifyOrderPayment,
} from "../services/orderEmailService.js";
import { createCashfreeRefund } from "../services/cashfreeService.js";
import {
  isValidVariantType,
  normalizeVariantType,
  formatVariantLabel,
} from "../utils/variantUtils.js";
import { notifyBackInStockForVariants } from "../services/restockNotificationService.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// @desc    Get dashboard executive KPI statistics
// @route   GET /api/admin/stats
// @access  Private / Admin
export const getAdminStats = async (req, res) => {
  try {
    // 1. Total revenue & orders count
    const revenueRes = await pool.query(`
      SELECT 
        COALESCE(SUM(total_amount - COALESCE(refunded_amount, 0)) FILTER (
          WHERE payment_status IN ('Paid', 'Partially refunded') AND payment_mode = 'live'
        ), 0) AS total_revenue,
        COUNT(*) AS total_orders,
        COUNT(*) FILTER (WHERE order_status = 'Confirmed') AS confirmed_orders,
        COUNT(*) FILTER (WHERE order_status = 'In Packaging') AS packaging_orders,
        COUNT(*) FILTER (WHERE order_status = 'Shipped') AS shipped_orders,
        COUNT(*) FILTER (WHERE order_status = 'Delivered') AS delivered_orders,
        COUNT(*) FILTER (WHERE order_status = 'Cancelled') AS cancelled_orders
      FROM orders WHERE order_status <> 'Awaiting payment'
    `);

    // 2. Product & variant metrics
    const productRes = await pool.query(`
      SELECT 
        COUNT(DISTINCT p.id) AS total_products,
        COUNT(pv.id) FILTER (WHERE pv.stock <= 5 AND pv.active = true) AS low_stock_count,
        COUNT(pv.id) FILTER (WHERE pv.stock = 0 AND pv.active = true) AS out_of_stock_count
      FROM products p
      LEFT JOIN product_variants pv ON p.id = pv.product_id
    `);

    // 3. Recent 5 orders
    const recentOrdersRes = await pool.query(`
      SELECT 
        o.id,
        o.order_number,
        o.customer_name,
        o.customer_email,
        o.total_amount,
        o.order_status,
        o.payment_method,
        o.created_at,
        COUNT(oi.id) AS items_count
      FROM orders o
      LEFT JOIN order_items oi ON o.id = oi.order_id
      GROUP BY o.id
      ORDER BY o.created_at DESC
      LIMIT 5
    `);

    res.json({
      revenue: Number(revenueRes.rows[0].total_revenue),
      totalOrders: Number(revenueRes.rows[0].total_orders),
      confirmedOrders: Number(revenueRes.rows[0].confirmed_orders),
      packagingOrders: Number(revenueRes.rows[0].packaging_orders),
      shippedOrders: Number(revenueRes.rows[0].shipped_orders),
      deliveredOrders: Number(revenueRes.rows[0].delivered_orders),
      cancelledOrders: Number(revenueRes.rows[0].cancelled_orders),
      totalProducts: Number(productRes.rows[0].total_products),
      lowStockCount: Number(productRes.rows[0].low_stock_count),
      outOfStockCount: Number(productRes.rows[0].out_of_stock_count),
      recentOrders: recentOrdersRes.rows,
    });
  } catch (error) {
    console.error("Admin stats error:", error);
    res.status(500).json({ message: "Failed to load admin statistics." });
  }
};

// @desc    Get all orders with optional search and status filter
// @route   GET /api/admin/orders
// @access  Private / Admin
export const getAdminOrders = async (req, res) => {
  try {
    const { status, search } = req.query;

    let query = `
      SELECT 
        o.*,
        COALESCE(
          json_agg(
            json_build_object(
              'id', oi.id,
              'productId', oi.product_id,
              'name', oi.product_name,
              'size_ml', oi.size_ml,
              'variant_type', COALESCE(oi.variant_type, 'sample'),
              'item_type', COALESCE(oi.item_type, 'product'),
              'discovery_set_id', oi.discovery_set_id,
              'selected_products', oi.selected_products,
              'selected_size_ml', oi.selected_size_ml,
              'total_volume_ml', oi.total_volume_ml,
              'price', oi.price,
              'quantity', oi.quantity,
              'image_url', oi.image_url
            )
          ) FILTER (WHERE oi.id IS NOT NULL),
          '[]'::json
        ) AS items,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', ot.id,
                'event_type', ot.event_type,
                'title', ot.title,
                'description', ot.description,
                'actor_type', ot.actor_type,
                'created_at', ot.created_at
              )
              ORDER BY ot.created_at ASC, ot.id ASC
            )
            FROM order_timeline ot
            WHERE ot.order_id = o.id
          ),
          '[]'::json
        ) AS timeline,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', el.id,
                'event_key', el.event_key,
                'notification_type', el.notification_type,
                'recipient', el.recipient,
                'subject', el.subject,
                'status', el.status,
                'error_message', el.error_message,
                'updated_at', el.updated_at
              )
              ORDER BY el.created_at DESC, el.id DESC
            )
            FROM order_email_logs el
            WHERE el.order_id = o.id
          ),
          '[]'::json
        ) AS email_logs
      FROM orders o
      LEFT JOIN order_items oi ON o.id = oi.order_id
      WHERE 1=1
    `;

    const params = [];

    if (status && status !== "All") {
      params.push(status);
      query += ` AND o.order_status = $${params.length}`;
    }

    if (search && search.trim() !== "") {
      params.push(`%${search.trim().toLowerCase()}%`);
      query += ` AND (
        LOWER(o.order_number) LIKE $${params.length}
        OR LOWER(o.cashfree_order_id) LIKE $${params.length}
        OR LOWER(o.cashfree_payment_id) LIKE $${params.length}
        OR LOWER(o.razorpay_order_id) LIKE $${params.length}
        OR LOWER(o.razorpay_payment_id) LIKE $${params.length}
        OR LOWER(o.customer_name) LIKE $${params.length}
        OR LOWER(o.customer_email) LIKE $${params.length}
        OR LOWER(o.customer_phone) LIKE $${params.length}
        OR LOWER(o.city) LIKE $${params.length}
      )`;
    }

    query += ` GROUP BY o.id ORDER BY o.created_at DESC`;

    const result = await pool.query(query, params);
    const enriched = result.rows.map((row) => ({
      ...row,
      tracking_url: getCourierTrackingUrl(row.courier_name, row.tracking_number),
    }));
    res.json(enriched);
  } catch (error) {
    console.error("Admin orders error:", error);
    res.status(500).json({ message: "Failed to retrieve orders." });
  }
};

// @desc    Update order status and tracking details
// @route   PUT /api/admin/orders/:id/status
// @access  Private / Admin
export const updateOrderStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0 || !/^\d+$/.test(String(id).trim())) {
      return res.status(400).json({ message: "Invalid order ID." });
    }
    const { orderStatus, courierName, trackingNumber, cancellationReason } = req.body;

    const validStatuses = [
      "Pending",
      "Confirmed",
      "In Packaging",
      "Shipped",
      "Out for Delivery",
      "Delivered",
      "Cancelled",
    ];

    if (orderStatus && !validStatuses.includes(orderStatus)) {
      return res.status(400).json({
        message: `Invalid order status. Must be one of: ${validStatuses.join(", ")}`,
      });
    }

    const currentRes = await pool.query("SELECT * FROM orders WHERE id = $1", [id]);
    if (currentRes.rows.length === 0) {
      return res.status(404).json({ message: "Order not found." });
    }
    const existing = currentRes.rows[0];

    if (["Awaiting payment", "Stock review"].includes(existing.order_status)) {
      if (!(existing.order_status === "Stock review" && orderStatus === "Cancelled")) {
        return res.status(409).json({
          message: `Cannot change status while order is in "${existing.order_status}".`,
        });
      }
    }

    if (
      ["Refunded", "Partially refunded"].includes(existing.payment_status) &&
      orderStatus &&
      orderStatus !== "Cancelled"
    ) {
      return res.status(409).json({
        message: "Refunded orders cannot be moved back into fulfillment.",
      });
    }

    const nextStatus = orderStatus || existing.order_status;
    const cleanCourier =
      courierName !== undefined ? (String(courierName || "").trim() || null) : existing.courier_name;
    const cleanTracking =
      trackingNumber !== undefined ? (String(trackingNumber || "").trim() || null) : existing.tracking_number;
    const cleanReason =
      cancellationReason !== undefined
        ? (String(cancellationReason || "").trim() || null)
        : existing.cancellation_reason;

    const statusChanged = nextStatus !== existing.order_status;
    const trackingChanged =
      cleanCourier !== existing.courier_name || cleanTracking !== existing.tracking_number;

    const result = await pool.query(
      `UPDATE orders
       SET
         order_status = $1::varchar,
         courier_name = $2,
         tracking_number = $3,
         cancellation_reason = $4,
         shipped_at = CASE WHEN $1::text = 'Shipped' AND shipped_at IS NULL THEN NOW() ELSE shipped_at END,
         delivered_at = CASE WHEN $1::text = 'Delivered' AND delivered_at IS NULL THEN NOW() ELSE delivered_at END,
         cancelled_at = CASE WHEN $1::text = 'Cancelled' AND cancelled_at IS NULL THEN NOW() ELSE cancelled_at END,
         updated_at = CURRENT_TIMESTAMP
       WHERE id = $5
       RETURNING *`,
      [nextStatus, cleanCourier, cleanTracking, cleanReason, numericId]
    );

    const updatedOrder = result.rows[0];

    if (statusChanged) {
      const descParts = [`Status changed from ${existing.order_status} to ${nextStatus}.`];
      if (cleanCourier || cleanTracking) {
        descParts.push(
          `Courier: ${cleanCourier || "Assigned"}, AWB: ${cleanTracking || "Pending"}`
        );
      }
      if (nextStatus === "Cancelled" && cleanReason) {
        descParts.push(`Reason: ${cleanReason}`);
      }
      await recordOrderEvent({
        orderId: updatedOrder.id,
        eventType: `status_${nextStatus.toLowerCase().replace(/\s+/g, "_")}`,
        title: `Order ${nextStatus}`,
        description: descParts.join(" "),
        actorType: "admin",
        actorId: req.user?.id || null,
      });
    } else if (trackingChanged && (cleanCourier || cleanTracking)) {
      await recordOrderEvent({
        orderId: updatedOrder.id,
        eventType: "shipment_updated",
        title: "Shipment Tracking Updated",
        description: `Courier: ${cleanCourier || "Assigned"}, AWB: ${cleanTracking || "Pending"}`,
        actorType: "admin",
        actorId: req.user?.id || null,
      });
    }

    // Dispatch lifecycle email ONLY when status actually changes or valid tracking details are added/corrected
    const hasValidTrackingUpdate =
      trackingChanged && Boolean(cleanTracking) && Boolean(cleanCourier);
    const shouldNotify =
      statusChanged ||
      (hasValidTrackingUpdate &&
        ["Confirmed", "In Packaging", "Shipped", "Out for Delivery"].includes(nextStatus));

    if (shouldNotify && validStatuses.includes(nextStatus) && nextStatus !== "Pending") {
      const emailEventType =
        !statusChanged && hasValidTrackingUpdate && ["Confirmed", "In Packaging"].includes(nextStatus)
          ? "Shipped"
          : nextStatus;
      await sendOrderLifecycleEmail(updatedOrder.id, emailEventType, {
        extra: { cancellationReason: cleanReason },
        eventKey: hasValidTrackingUpdate
          ? `customer:${emailEventType}:${cleanCourier}:${cleanTracking}`
          : `customer:${emailEventType}`,
      });
    }

    const [timeline, email_logs] = await Promise.all([
      getOrderTimeline(updatedOrder.id),
      getOrderEmailLogs(updatedOrder.id),
    ]);

    res.json({
      message: statusChanged || trackingChanged ? "Order updated successfully." : "No changes detected.",
      order: {
        ...updatedOrder,
        tracking_url: getCourierTrackingUrl(updatedOrder.courier_name, updatedOrder.tracking_number),
        timeline,
        email_logs,
      },
    });
  } catch (error) {
    console.error("Update order error:", error);
    const safeDetail = error?.code
      ? `Database error (${error.code}): ${error.message}`
      : error?.message || "Unexpected server error while updating shipment details.";
    res.status(500).json({ message: safeDetail });
  }
};

// @desc    Initiate Cashfree refund for a paid online order
// @route   POST /api/admin/orders/:id/refund
// @access  Private / Admin
export const initiateAdminRefund = async (req, res) => {
  try {
    const { id } = req.params;
    const { amount, reason } = req.body || {};
    const orderRes = await pool.query("SELECT * FROM orders WHERE id = $1", [id]);
    if (!orderRes.rows.length) {
      return res.status(404).json({ message: "Order not found." });
    }
    const order = orderRes.rows[0];
    if (!order.cashfree_order_id) {
      return res.status(400).json({ message: "Only Cashfree online orders can be refunded here." });
    }
    if (!["Paid", "Partially refunded"].includes(order.payment_status)) {
      return res.status(409).json({ message: "Order must be Paid before initiating a refund." });
    }

    const remaining = Math.max(0, Number(order.total_amount) - Number(order.refunded_amount || 0));
    const refundAmount = amount ? Number(amount) : remaining;
    if (!Number.isFinite(refundAmount) || refundAmount <= 0 || refundAmount > remaining + 0.01) {
      return res.status(400).json({ message: `Refund amount must be between ₹1 and ₹${remaining.toFixed(2)}.` });
    }

    const gwRefund = await createCashfreeRefund({
      cashfreeOrderId: order.cashfree_order_id,
      refundAmount,
      refundNote: reason || `Refund for ${order.order_number}`,
    });

    const gwStatus = String(gwRefund?.refund_status || "").toUpperCase();
    const newRefundStatus =
      gwStatus === "SUCCESS"
        ? Math.abs(refundAmount - remaining) < 0.01
          ? "Refunded"
          : "Partially refunded"
        : gwStatus === "CANCELLED" || gwStatus === "ONHOLD"
        ? "Refund Failed"
        : "Refund Processing";

    const nextPaymentStatus =
      newRefundStatus === "Refunded"
        ? "Refunded"
        : newRefundStatus === "Partially refunded"
        ? "Partially refunded"
        : order.payment_status;

    const newRefundedTotal =
      gwStatus === "SUCCESS"
        ? Number(order.refunded_amount || 0) + refundAmount
        : Number(order.refunded_amount || 0);

    const updated = await pool.query(
      `UPDATE orders
       SET refund_status = $1,
           payment_status = $2,
           refunded_amount = $3,
           updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [newRefundStatus, nextPaymentStatus, newRefundedTotal, order.id]
    );

    await recordOrderEvent({
      orderId: order.id,
      eventType: "refund_initiated",
      title: newRefundStatus,
      description: `Refund of ₹${refundAmount.toFixed(2)} initiated via Cashfree (${gwRefund?.refund_id || "pending"}).`,
      actorType: "admin",
      actorId: req.user?.id || null,
    });

    await sendOrderLifecycleEmail(order.id, "refund_update", {
      eventKey: `customer:refund:${gwRefund?.refund_id || Date.now()}`,
    });

    res.json({
      message: `Refund status: ${newRefundStatus}`,
      order: updated.rows[0],
    });
  } catch (error) {
    console.error("Initiate refund error:", error);
    res.status(502).json({ message: error.message || "Failed to initiate Cashfree refund." });
  }
};

// @desc    Mark a COD order as Paid after cash collection (strictly blocked for online orders)
// @route   POST /api/admin/orders/:id/collect-cod
// @access  Private / Admin
export const collectCodPayment = async (req, res) => {
  try {
    const { id } = req.params;
    const orderRes = await pool.query("SELECT * FROM orders WHERE id = $1", [id]);
    if (!orderRes.rows.length) {
      return res.status(404).json({ message: "Order not found." });
    }
    const order = orderRes.rows[0];
    const paymentInfo = classifyOrderPayment(order);
    if (!paymentInfo.isCod) {
      return res.status(400).json({
        message: "Online orders cannot be manually marked as Paid without verified gateway confirmation.",
      });
    }
    if (order.payment_status === "Paid") {
      return res.json({ message: "COD payment is already marked Paid.", order });
    }

    const updated = await pool.query(
      `UPDATE orders
       SET payment_status = 'Paid',
           paid_at = COALESCE(paid_at, NOW()),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [order.id]
    );

    await recordOrderEvent({
      orderId: order.id,
      eventType: "payment_received",
      title: "COD Payment Collected",
      description: `Cash on Delivery amount ₹${order.total_amount} collected.`,
      actorType: "admin",
      actorId: req.user?.id || null,
    });

    await sendOrderLifecycleEmail(order.id, "payment_received");

    res.json({
      message: "COD payment marked as Paid.",
      order: updated.rows[0],
    });
  } catch (error) {
    console.error("Collect COD payment error:", error);
    res.status(500).json({ message: "Failed to record COD payment." });
  }
};

// @desc    Retry a failed email notification from order_email_logs
// @route   POST /api/admin/orders/:id/retry-email/:logId
// @access  Private / Admin
export const retryAdminOrderEmail = async (req, res) => {
  try {
    const { id, logId } = req.params;
    const result = await retryOrderEmailLog(id, logId);
    const email_logs = await getOrderEmailLogs(id);
    if (!result.success) {
      return res.status(400).json({
        message: result.error || "Email retry failed.",
        email_logs,
      });
    }
    res.json({
      message: "Notification email sent successfully.",
      email_logs,
    });
  } catch (error) {
    console.error("Retry email error:", error);
    res.status(500).json({ message: "Failed to retry notification email." });
  }
};

// @desc    Get all catalog products with all size variants & stocks
// @route   GET /api/admin/products
// @access  Private / Admin
export const getAdminProducts = async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        p.*,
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
      LEFT JOIN product_variants pv ON p.id = pv.product_id
      GROUP BY p.id
      ORDER BY p.name ASC
    `);

    res.json(result.rows);
  } catch (error) {
    console.error("Admin products error:", error);
    res.status(500).json({ message: "Failed to retrieve products." });
  }
};

// @desc    Create new fragrance product with decant variants
// @route   POST /api/admin/products
// @access  Private / Admin
export const createProduct = async (req, res) => {
  const client = await pool.connect();
  try {
    const {
      name,
      brand,
      description,
      imageUrl,
      category,
      gender,
      weather,
      type,
      fullBottlePrice,
      variants = [],
      // Fragrance Profile Fields
      topNotes = [],
      middleNotes = [],
      baseNotes = [],
      accords = [],
      vibe = null,
      longevity = null,
      projection = null,
      whenToWear = {},
    } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ message: "Product name is required." });
    }

    let cleanImageUrl = imageUrl ? imageUrl.trim() : null;
    if (cleanImageUrl && cleanImageUrl.startsWith("data:image/")) {
      const match = cleanImageUrl.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (match) {
        const mimeType = `image/${match[1].toLowerCase()}`;
        const buffer = Buffer.from(match[2], "base64");
        const uploaded = await uploadPerfumeImage({ buffer, filename: name, mimeType });
        cleanImageUrl = uploaded.imageUrl;
      }
    }

    await client.query("BEGIN");

    // 1. Insert product
    const productResult = await client.query(
      `INSERT INTO products 
        (name, brand, description, image_url, category, gender, weather, type, full_bottle_price,
         top_notes, middle_notes, base_notes, accords, vibe, longevity, projection, when_to_wear)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
       RETURNING *`,
      [
        name.trim(),
        brand ? brand.trim() : null,
        description ? description.trim() : null,
        cleanImageUrl,
        category || "Designer",
        gender || "Unisex",
        weather || "All-Season",
        type || "EDP",
        fullBottlePrice ? Number(fullBottlePrice) : null,
        Array.isArray(topNotes) ? topNotes.filter(Boolean) : [],
        Array.isArray(middleNotes) ? middleNotes.filter(Boolean) : [],
        Array.isArray(baseNotes) ? baseNotes.filter(Boolean) : [],
        JSON.stringify(Array.isArray(accords) ? accords : []),
        vibe ? vibe.trim() : null,
        longevity ? longevity.trim() : null,
        projection ? projection.trim() : null,
        JSON.stringify(whenToWear || {}),
      ]
    );

    const product = productResult.rows[0];

    // 2. Insert variants (if provided)
    const insertedVariants = [];
    if (Array.isArray(variants) && variants.length > 0) {
      for (const v of variants) {
        const sizeMl = Number(v.size_ml);
        const price = Number(v.price);
        if (!Number.isFinite(sizeMl) || sizeMl <= 0 || !Number.isFinite(price) || price <= 0) continue;
        if (v.variant_type !== undefined && v.variant_type !== null && v.variant_type !== "" && !isValidVariantType(String(v.variant_type))) {
          await client.query("ROLLBACK");
          return res.status(400).json({ message: `Invalid variant type: ${v.variant_type}` });
        }
        const variantType = normalizeVariantType(v.variant_type);
        const vResult = await client.query(
          `INSERT INTO product_variants 
            (product_id, size_ml, variant_type, price, stock, active)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING *`,
          [
            product.id,
            sizeMl,
            variantType,
            price,
            v.stock !== undefined ? Number(v.stock) : 50,
            v.active !== undefined ? Boolean(v.active) : true,
          ]
        );
        insertedVariants.push(vResult.rows[0]);
      }
    }

    await client.query("COMMIT");
    invalidateProductCache();

    res.status(201).json({
      message: "Fragrance created successfully.",
      product: {
        ...product,
        variants: insertedVariants,
      },
    });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Create product error:", error);
    res.status(500).json({ message: "Failed to create fragrance." });
  } finally {
    client.release();
  }
};

// @desc    Update existing product and its decant variants
// @route   PUT /api/admin/products/:id
// @access  Private / Admin
export const updateProduct = async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const {
      name,
      brand,
      description,
      imageUrl,
      category,
      gender,
      weather,
      type,
      fullBottlePrice,
      variants = [],
      // Fragrance Profile Fields
      topNotes,
      middleNotes,
      baseNotes,
      accords,
      vibe,
      longevity,
      projection,
      whenToWear,
      is_placeholder,
      isPlaceholder,
    } = req.body;
    const nextIsPlaceholder =
      is_placeholder !== undefined
        ? Boolean(is_placeholder)
        : isPlaceholder !== undefined
        ? Boolean(isPlaceholder)
        : null;

    let cleanImageUrl = imageUrl !== undefined ? (imageUrl ? imageUrl.trim() : null) : undefined;
    if (cleanImageUrl && cleanImageUrl.startsWith("data:image/")) {
      const match = cleanImageUrl.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (match) {
        const mimeType = `image/${match[1].toLowerCase()}`;
        const buffer = Buffer.from(match[2], "base64");
        const uploaded = await uploadPerfumeImage({ buffer, filename: name || "perfume", mimeType });
        cleanImageUrl = uploaded.imageUrl;
      }
    }

    // Check existing image to clean up if replaced
    const existingProductRes = await client.query("SELECT image_url FROM products WHERE id = $1", [id]);
    const oldImageUrl = existingProductRes.rows[0]?.image_url;

    await client.query("BEGIN");

    // 1. Update product base info
    const updateResult = await client.query(
      `UPDATE products
       SET 
         name = COALESCE(NULLIF(TRIM($1), ''), name),
         brand = TRIM($2),
         description = TRIM($3),
         image_url = CASE WHEN $4::text IS NOT NULL THEN TRIM($4) ELSE image_url END,
         category = COALESCE(NULLIF(TRIM($5), ''), category),
         gender = COALESCE(NULLIF(TRIM($6), ''), gender),
         weather = TRIM($7),
         type = TRIM($8),
         full_bottle_price = $9,
         top_notes    = COALESCE($11, top_notes),
         middle_notes = COALESCE($12, middle_notes),
         base_notes   = COALESCE($13, base_notes),
         accords      = COALESCE($14::jsonb, accords),
         vibe         = COALESCE($15, vibe),
         longevity    = COALESCE($16, longevity),
         projection   = COALESCE($17, projection),
         when_to_wear = COALESCE($18::jsonb, when_to_wear),
         is_placeholder = COALESCE($19::boolean, is_placeholder)
       WHERE id = $10
       RETURNING *`,
      [
        name ? name.trim() : null,
        brand ? brand.trim() : null,
        description !== undefined ? (description ? description.trim() : null) : null,
        cleanImageUrl !== undefined ? cleanImageUrl : null,
        category ? category.trim() : "Designer",
        gender ? gender.trim() : "Unisex",
        weather !== undefined ? (weather ? weather.trim() : null) : null,
        type !== undefined ? (type ? type.trim() : null) : null,
        fullBottlePrice !== undefined && fullBottlePrice !== "" ? Number(fullBottlePrice) : null,
        id,
        topNotes !== undefined ? (Array.isArray(topNotes) ? topNotes.filter(Boolean) : []) : null,
        middleNotes !== undefined ? (Array.isArray(middleNotes) ? middleNotes.filter(Boolean) : []) : null,
        baseNotes !== undefined ? (Array.isArray(baseNotes) ? baseNotes.filter(Boolean) : []) : null,
        accords !== undefined ? JSON.stringify(Array.isArray(accords) ? accords : []) : null,
        vibe !== undefined ? (vibe ? vibe.trim() : null) : null,
        longevity !== undefined ? (longevity ? longevity.trim() : null) : null,
        projection !== undefined ? (projection ? projection.trim() : null) : null,
        whenToWear !== undefined ? JSON.stringify(whenToWear || {}) : null,
        nextIsPlaceholder,
      ]
    );

    if (updateResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ message: "Product not found." });
    }

    // 2. Synchronize variants if provided (validate, delete removed FIRST, then update existing & insert new)
    if (Array.isArray(variants)) {
      const normalizedVariants = [];
      const seenKeys = new Set();

      for (const v of variants) {
        if (
          v.variant_type !== undefined &&
          v.variant_type !== null &&
          v.variant_type !== "" &&
          !isValidVariantType(String(v.variant_type))
        ) {
          await client.query("ROLLBACK");
          return res.status(400).json({ message: `Invalid variant type: ${v.variant_type}` });
        }

        const variantType = normalizeVariantType(v.variant_type);
        const sizeMl = Number(v.size_ml);
        const price = Number(v.price);
        const stock = Number(v.stock ?? 0);
        const active = v.active !== undefined ? Boolean(v.active) : true;
        const rawId = v.id !== undefined && v.id !== null && v.id !== "" ? Number(v.id) : null;

        if (rawId !== null && (!Number.isInteger(rawId) || rawId <= 0)) {
          await client.query("ROLLBACK");
          return res.status(400).json({ message: "Invalid variant ID provided." });
        }

        if (!Number.isFinite(sizeMl) || sizeMl <= 0 || !Number.isFinite(price) || price <= 0) {
          await client.query("ROLLBACK");
          return res.status(400).json({ message: "Each variant must have a positive size (ml) and price." });
        }

        if (!Number.isFinite(stock) || stock < 0) {
          await client.query("ROLLBACK");
          return res.status(400).json({ message: "Variant stock cannot be negative." });
        }

        const key = `${variantType}:${sizeMl.toFixed(2)}`;
        if (seenKeys.has(key)) {
          await client.query("ROLLBACK");
          return res.status(409).json({
            message: `Duplicate variant: ${formatVariantLabel(sizeMl, variantType)} appears more than once. Please use a different size or variant type.`,
          });
        }
        seenKeys.add(key);

        normalizedVariants.push({ id: rawId, variantType, sizeMl, price, stock: Math.floor(stock), active });
      }

      // Snapshot existing variant stocks before modifying so we can detect 0 -> >0 restocks after COMMIT
      const prevVariantsRes = await client.query(
        `SELECT id, stock FROM product_variants WHERE product_id = $1`,
        [id]
      );
      const previousStockByVariantId = new Map(
        prevVariantsRes.rows.map((row) => [Number(row.id), Number(row.stock ?? 0)])
      );
      var restockTransitions = [];

      // Delete removed variants FIRST so re-adding/changing to a freed (variant_type, size_ml) never hits UNIQUE constraint
      const existingKeptIds = normalizedVariants
        .filter((v) => v.id !== null)
        .map((v) => v.id);

      if (existingKeptIds.length > 0) {
        await client.query(
          `DELETE FROM product_variants WHERE product_id = $1 AND NOT (id = ANY($2::int[]))`,
          [id, existingKeptIds]
        );
      } else {
        await client.query(`DELETE FROM product_variants WHERE product_id = $1`, [id]);
      }

      // Update existing variants (or insert if client supplied an unknown id? No, verify row exists)
      for (const v of normalizedVariants) {
        if (v.id !== null) {
          const prevStock = previousStockByVariantId.get(Number(v.id)) ?? 0;
          const upd = await client.query(
            `UPDATE product_variants
             SET 
               size_ml = $1,
               variant_type = $2,
               price = $3,
               stock = $4,
               active = $5
             WHERE id = $6 AND product_id = $7
             RETURNING id`,
            [v.sizeMl, v.variantType, v.price, v.stock, v.active, v.id, id]
          );
          if (upd.rows.length === 0) {
            await client.query("ROLLBACK");
            return res.status(404).json({
              message: `Variant ID ${v.id} was not found for this fragrance. Please refresh and try again.`,
            });
          }
          if (prevStock <= 0 && v.stock > 0) {
            restockTransitions.push({
              variantId: v.id,
              productId: Number(id),
              previousStock: prevStock,
              newStock: v.stock,
              sizeMl: v.sizeMl,
              variantType: v.variantType,
            });
          }
        } else {
          await client.query(
            `INSERT INTO product_variants
              (product_id, size_ml, variant_type, price, stock, active)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [id, v.sizeMl, v.variantType, v.price, v.stock, v.active]
          );
        }
      }
    }

    await client.query("COMMIT");
    invalidateProductCache();

    // Notify subscribers for any variants whose stock transitioned from 0 to > 0 (non-blocking)
    if (typeof restockTransitions !== "undefined" && restockTransitions.length > 0) {
      notifyBackInStockForVariants(restockTransitions).catch((err) =>
        console.warn("[RestockNotify] Background notification error:", err.message)
      );
    }

    // If perfume image was replaced, automatically delete previous image to avoid duplicates
    if (cleanImageUrl && oldImageUrl && cleanImageUrl !== oldImageUrl) {
      deletePerfumeImage(oldImageUrl).catch((err) =>
        console.warn("[Storage Cleanup] Could not delete replaced image:", err.message)
      );
    }

    // Re-fetch updated product with all variants
    const finalResult = await pool.query(
      `
      SELECT 
        p.*,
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
      LEFT JOIN product_variants pv ON p.id = pv.product_id
      WHERE p.id = $1
      GROUP BY p.id
    `,
      [id]
    );

    res.json({
      message: "Product updated successfully.",
      product: finalResult.rows[0],
    });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Update product error:", {
      code: error.code,
      constraint: error.constraint,
      detail: error.detail,
      message: error.message,
    });
    if (error.code === "23505") {
      return res.status(409).json({
        message: "A variant with the same type and size (ml) already exists for this fragrance. Please use a different size or variant type.",
      });
    }
    if (error.code === "23514") {
      return res.status(400).json({
        message: "Invalid variant value rejected by database constraints. Please check variant type, size, price, and stock.",
      });
    }
    if (error.code === "22P02") {
      return res.status(400).json({
        message: "Invalid numeric value in product or variant fields. Please check your inputs.",
      });
    }
    res.status(500).json({ message: "Failed to update fragrance." });
  } finally {
    client.release();
  }
};

// @desc    Delete fragrance product and its variants
// @route   DELETE /api/admin/products/:id
// @access  Private / Admin
export const deleteProduct = async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    await client.query("BEGIN");
    await client.query("DELETE FROM product_variants WHERE product_id = $1", [id]);
    const result = await client.query("DELETE FROM products WHERE id = $1 RETURNING id, name, image_url", [id]);
    await client.query("COMMIT");
    invalidateProductCache();

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Product not found." });
    }

    // Purge perfume image from storage upon product deletion
    if (result.rows[0]?.image_url) {
      deletePerfumeImage(result.rows[0].image_url).catch((err) =>
        console.warn("[Storage Cleanup] Could not delete image on product delete:", err.message)
      );
    }

    res.json({
      message: `Product '${result.rows[0].name}' deleted successfully.`,
    });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Delete product error:", error);
    res.status(500).json({ message: "Failed to delete product." });
  } finally {
    client.release();
  }
};

// @desc    Get all reviews for moderation
// @route   GET /api/admin/reviews
// @access  Private / Admin
export const getAdminReviews = async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT * FROM reviews WHERE deleted_at IS NULL ORDER BY created_at DESC
    `);
    res.json(result.rows);
  } catch (error) {
    console.error("Admin reviews error:", error);
    res.status(500).json({ message: "Failed to retrieve reviews." });
  }
};

async function updateProductArchiveFlag(req, res, isArchived) {
  const { id } = req.params;
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0 || !/^\d+$/.test(String(id).trim())) {
    return res.status(400).json({ success: false, message: "Invalid product ID." });
  }

  const result = await pool.query(
    `UPDATE products
     SET is_archived = $1::boolean,
         archived_at = CASE WHEN $1::boolean THEN NOW() ELSE NULL END
     WHERE id = $2
     RETURNING *`,
    [isArchived, numericId]
  );

  if (result.rows.length === 0) {
    return res.status(404).json({ success: false, message: "Product not found." });
  }

  invalidateProductCache();
  const updatedProduct = result.rows[0];

  return res.json({
    success: true,
    message: isArchived ? "Product archived successfully" : "Product unarchived successfully",
    product: updatedProduct,
  });
}

// @desc    Archive an entire product (product-level visibility toggle)
// @route   PUT /api/admin/products/:id/archive
// @access  Private / Admin
export const archiveProduct = async (req, res) => {
  try {
    return await updateProductArchiveFlag(req, res, true);
  } catch (error) {
    console.error("Archive product error:", error);
    return res.status(500).json({ success: false, message: "Failed to archive product." });
  }
};

// @desc    Unarchive an entire product (restore storefront visibility)
// @route   PUT /api/admin/products/:id/unarchive
// @access  Private / Admin
export const unarchiveProduct = async (req, res) => {
  try {
    return await updateProductArchiveFlag(req, res, false);
  } catch (error) {
    console.error("Unarchive product error:", error);
    return res.status(500).json({ success: false, message: "Failed to unarchive product." });
  }
};

// @desc    Archive or unarchive an entire product via explicit boolean body
// @route   PUT /api/admin/products/:id/archive
// @access  Private / Admin
export const setProductArchiveStatus = async (req, res) => {
  try {
    const { isArchived } = req.body || {};
    if (typeof isArchived !== "boolean") {
      return res.status(400).json({ success: false, message: "isArchived boolean field is required." });
    }
    return await updateProductArchiveFlag(req, res, isArchived);
  } catch (error) {
    console.error("Archive product error:", error);
    return res.status(500).json({ success: false, message: "Failed to update product archive status." });
  }
};

// @desc    Update single decant variant stock quantity & active state
// @route   PUT /api/admin/variants/:id/stock
// @access  Private / Admin
export const updateVariantStock = async (req, res) => {
  try {
    const { id } = req.params;
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0 || !/^\d+$/.test(String(id).trim())) {
      return res.status(400).json({ message: "Invalid variant ID." });
    }
    const { stock, active } = req.body;

    if (stock === undefined && active === undefined) {
      return res.status(400).json({ message: "Stock quantity or active state is required." });
    }

    const cleanStock = stock !== undefined ? Math.max(0, parseInt(stock, 10) || 0) : null;

    // Fetch previous stock so we only trigger back-in-stock alerts on 0 -> >0 transitions
    const prevRes = await pool.query(
      "SELECT id, product_id, stock, size_ml, variant_type FROM product_variants WHERE id = $1",
      [numericId]
    );
    if (prevRes.rows.length === 0) {
      return res.status(404).json({ message: "Decant variant not found." });
    }
    const previousStock = Number(prevRes.rows[0].stock ?? 0);

    let query;
    let params;

    if (cleanStock !== null && active !== undefined) {
      query = `
        UPDATE product_variants
        SET stock = $1, active = $2
        WHERE id = $3
        RETURNING *
      `;
      params = [cleanStock, Boolean(active), numericId];
    } else if (cleanStock !== null) {
      query = `
        UPDATE product_variants
        SET stock = $1
        WHERE id = $2
        RETURNING *
      `;
      params = [cleanStock, numericId];
    } else {
      query = `
        UPDATE product_variants
        SET active = $1
        WHERE id = $2
        RETURNING *
      `;
      params = [Boolean(active), numericId];
    }

    const result = await pool.query(query, params);

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Decant variant not found." });
    }

    const updatedVariant = result.rows[0];
    invalidateProductCache();

    // Notify customers subscribed to this exact variant when stock moves from 0 to > 0 (non-blocking)
    if (cleanStock !== null && previousStock <= 0 && Number(updatedVariant.stock ?? 0) > 0) {
      notifyBackInStockForVariants([
        {
          variantId: updatedVariant.id,
          productId: updatedVariant.product_id,
          previousStock,
          newStock: Number(updatedVariant.stock),
          sizeMl: updatedVariant.size_ml,
          variantType: updatedVariant.variant_type,
        },
      ]).catch((err) =>
        console.warn("[RestockNotify] Background notification error:", err.message)
      );
    }

    // Trigger low stock email alert to owner when stock drops to <= 5
    if (cleanStock !== null && cleanStock <= 5) {
      (async () => {
        try {
          const prodRes = await pool.query(
            "SELECT name, brand FROM products WHERE id = $1",
            [updatedVariant.product_id]
          );
          const productName = prodRes.rows[0]?.name || "Fragrance";
          const ownerEmail = getPrimaryAdminEmail();

          if (process.env.RESEND_API_KEY && process.env.EMAIL_FROM) {
            const { sendEmail } = await import("../services/emailService.js");
            await sendEmail({
              to: ownerEmail,
              subject: `🚨 Low Stock Alert: ${productName} (${formatVariantLabel(updatedVariant.size_ml, updatedVariant.variant_type)}) has only ${cleanStock} bottle(s) left!`,
              html: `
                <div style="font-family: Arial, sans-serif; background: #11110f; color: #f4efe6; padding: 24px; border-radius: 8px; border: 1px solid rgba(198,161,91,0.3);">
                  <h2 style="color: #c6a15b; margin-top: 0;">The Decant Bar · Inventory Alert</h2>
                  <p>Attention Owner,</p>
                  <p>A fragrance variant is running low on inventory and requires restocking:</p>
                  <div style="background: #171715; border-left: 4px solid #c6a15b; padding: 16px; margin: 16px 0;">
                    <p style="margin: 4px 0;"><strong>Fragrance:</strong> ${productName}</p>
                    <p style="margin: 4px 0;"><strong>Variant:</strong> ${formatVariantLabel(updatedVariant.size_ml, updatedVariant.variant_type)}</p>
                    <p style="margin: 4px 0;"><strong>Remaining Stock:</strong> <span style="color: ${cleanStock === 0 ? '#ef4444' : '#f59e0b'}; font-weight: bold;">${cleanStock} bottle(s) ${cleanStock === 0 ? '(SOLD OUT)' : ''}</span></p>
                  </div>
                  <p>You can adjust bottle stock directly from your <a href="http://localhost:5173/admin/inventory" style="color: #c6a15b; font-weight: bold;">Inventory Operations Hub</a>.</p>
                </div>
              `,
              text: `Low Stock Alert: ${productName} (${formatVariantLabel(updatedVariant.size_ml, updatedVariant.variant_type)}) has only ${cleanStock} bottle(s) left. Please restock in your inventory hub.`,
            });
          }
        } catch (emailErr) {
          console.warn("Low stock alert email skipped/failed:", emailErr.message);
        }
      })();
    }

    res.json({
      message: "Variant stock updated successfully.",
      variant: updatedVariant,
    });
  } catch (error) {
    console.error("Update variant stock error:", error);
    res.status(500).json({ message: "Failed to update decant variant stock." });
  }
};

// @desc    Bulk set all variants stock in database (e.g. Set all to 10)
// @route   POST /api/admin/variants/bulk-stock
// @access  Private / Admin
export const bulkUpdateAllStock = async (req, res) => {
  try {
    const { stock = 10 } = req.body;
    const cleanStock = Math.max(0, parseInt(stock, 10) || 0);

    let restockCandidates = [];
    if (cleanStock > 0) {
      const oosRes = await pool.query(
        "SELECT id, product_id, stock, size_ml, variant_type FROM product_variants WHERE COALESCE(stock, 0) <= 0"
      );
      restockCandidates = oosRes.rows.map((row) => ({
        variantId: row.id,
        productId: row.product_id,
        previousStock: Number(row.stock ?? 0),
        newStock: cleanStock,
        sizeMl: row.size_ml,
        variantType: row.variant_type,
      }));
    }

    const result = await pool.query("UPDATE product_variants SET stock = $1 RETURNING id", [cleanStock]);
    invalidateProductCache();

    if (restockCandidates.length > 0) {
      notifyBackInStockForVariants(restockCandidates).catch((err) =>
        console.warn("[RestockNotify] Bulk restock notification error:", err.message)
      );
    }

    res.json({
      message: `All ${result.rowCount} bottle variants successfully updated to ${cleanStock} units.`,
      updatedCount: result.rowCount,
    });
  } catch (error) {
    console.error("Bulk stock update error:", error);
    res.status(500).json({ message: "Failed to bulk update variant stock." });
  }
};

// @desc    Upload product bottle image (saves to public/images/perfumes or returns data URI fallback)
// @route   POST /api/admin/upload-image
// @access  Private / Admin
export const uploadProductImage = async (req, res) => {
  try {
    const { image, filename } = req.body;
    if (!image) {
      return res.status(400).json({ message: "No image data provided" });
    }

    const ALLOWED_IMAGE_SUBTYPES = new Set(["jpeg", "jpg", "png", "webp", "avif"]);
    // Match data URI scheme: data:image/png;base64,....
    const matches = typeof image === "string"
      ? image.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/)
      : null;
    if (!matches) {
      if (typeof image === "string" && (/^https?:\/\//i.test(image.trim()) || image.trim().startsWith("/images/"))) {
        return res.json({ success: true, imageUrl: image.trim() });
      }
      return res.status(400).json({ message: "Invalid image URL or data format." });
    }

    const subtype = matches[1].toLowerCase();
    if (!ALLOWED_IMAGE_SUBTYPES.has(subtype)) {
      return res.status(400).json({ message: "Unsupported image type. Allowed: JPEG, PNG, WebP, AVIF." });
    }

    const mimeType = `image/${subtype === "jpg" ? "jpeg" : subtype}`;
    const base64Data = matches[2];
    const buffer = Buffer.from(base64Data, "base64");
    if (buffer.length > 10 * 1024 * 1024) {
      return res.status(400).json({ message: "Image size must not exceed 10MB." });
    }

    const result = await uploadPerfumeImage({
      buffer,
      filename: filename || "perfume",
      mimeType,
    });

    return res.json({
      success: true,
      imageUrl: result.imageUrl,
      storage: result.storage,
    });
  } catch (error) {
    console.error("Upload image error:", error);
    res.status(500).json({ message: "Failed to process image upload." });
  }
};

/**
 * Format title casing for note display name
 */
function formatNoteTitle(name) {
  if (!name || typeof name !== "string") return "";
  const minorWords = new Set(["of", "the", "de", "and", "or", "in"]);
  return name
    .trim()
    .split(/\s+/)
    .map((word, wIdx) => {
      return word
        .split("-")
        .map((part, pIdx) => {
          const lower = part.toLowerCase();
          if (wIdx > 0 && pIdx > 0 && minorWords.has(lower)) return lower;
          return lower.charAt(0).toUpperCase() + lower.slice(1);
        })
        .join("-");
    })
    .join(" ");
}

// @desc    Search candidate images for a fragrance note using Unsplash, Pexels, or Wikimedia
// @route   GET /api/admin/notes/search-images
// @access  Private / Admin
export const searchFragranceNoteImages = async (req, res) => {
  try {
    const { q, customQuery } = req.query;
    if (!q && !customQuery) {
      return res.status(400).json({ message: "Search query 'q' or 'customQuery' is required." });
    }

    const result = await searchNoteImages(q || customQuery, customQuery);
    return res.json(result);
  } catch (error) {
    console.error("Search note images error:", error);
    return res.status(500).json({ message: "Failed to search images for note." });
  }
};

// @desc    Save an image permanently against a fragrance note in the shared library
// @route   POST /api/admin/notes/save-image
// @access  Private / Admin
export const saveFragranceNoteImage = async (req, res) => {
  try {
    const { noteName, imageUrl, imageBase64, filename, source } = req.body;
    if (!noteName || typeof noteName !== "string" || !noteName.trim()) {
      return res.status(400).json({ message: "Note name is required." });
    }

    const clean = noteName.trim();
    const noteKey = clean.toLowerCase();
    const formattedName = formatNoteTitle(clean);

    let savedImageUrl = null;
    let savedSource = source || "auto";

    if (imageBase64) {
      // Manual upload from client
      const matches = typeof imageBase64 === "string"
        ? imageBase64.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/)
        : null;
      if (!matches) {
        return res.status(400).json({ message: "Invalid image data format." });
      }
      const ext = matches[1].toLowerCase();
      if (!["jpeg", "jpg", "png", "webp", "avif"].includes(ext)) {
        return res.status(400).json({ message: "Unsupported image type. Allowed: JPEG, PNG, WebP, AVIF." });
      }
      const buffer = Buffer.from(matches[2], "base64");
      if (buffer.length > 10 * 1024 * 1024) {
        return res.status(400).json({ message: "Image size must not exceed 10MB." });
      }
      const uploadRes = await uploadNoteImage({
        buffer,
        noteKey,
        filename: filename || `${noteKey}.${ext}`,
        mimeType: `image/${ext === "jpg" ? "jpeg" : ext}`,
      });
      savedImageUrl = uploadRes.imageUrl;
      savedSource = "manual";
    } else if (imageUrl) {
      // Download remote image and store permanently
      const uploadRes = await uploadNoteImage({
        url: imageUrl,
        noteKey,
        filename: `${noteKey}.jpg`,
      });
      savedImageUrl = uploadRes.imageUrl;
    } else {
      return res.status(400).json({ message: "Either imageUrl or imageBase64 must be provided." });
    }

    // Persist into PostgreSQL fragrance_notes table
    const dbRes = await pool.query(
      `INSERT INTO fragrance_notes (name, key, image_url, source)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (key)
       DO UPDATE SET
         image_url = EXCLUDED.image_url,
         name = EXCLUDED.name,
         source = EXCLUDED.source,
         updated_at = CURRENT_TIMESTAMP
       RETURNING *;`,
      [formattedName, noteKey, savedImageUrl, savedSource]
    );

    // Also sync to localNotesMap.json on disk if present
    try {
      const localMapPath = path.resolve(__dirname, "../../src/data/localNotesMap.json");
      const currentMap = JSON.parse(await fs.readFile(localMapPath, "utf8"));
      currentMap[noteKey] = savedImageUrl;
      await fs.writeFile(localMapPath, JSON.stringify(currentMap, null, 2), "utf8");
    } catch (diskErr) {
      // Non-fatal if filesystem is read-only
      console.warn("Could not write localNotesMap.json on disk:", diskErr.message);
    }

    return res.json({
      success: true,
      message: `Image for '${formattedName}' saved successfully.`,
      note: {
        id: dbRes.rows[0]?.id,
        name: formattedName,
        key: noteKey,
        imageUrl: savedImageUrl,
        source: savedSource,
      },
    });
  } catch (error) {
    console.error("Save note image error:", error);
    return res.status(500).json({ message: error.message || "Failed to save note image." });
  }
};

// @desc    Get all custom/saved fragrance notes from shared library
// @route   GET /api/admin/notes
// @access  Private / Admin (or public via products route)
export const getCustomFragranceNotes = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, name, key, image_url AS "imageUrl", source, updated_at AS "updatedAt" FROM fragrance_notes ORDER BY name ASC`
    );
    return res.json(mergeGeneratedNotes(generatedNoteBatch, result.rows));
  } catch (error) {
    console.error("Get fragrance notes error:", error);
    return res.status(500).json({ message: "Failed to retrieve fragrance notes." });
  }
};


