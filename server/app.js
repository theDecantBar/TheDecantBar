
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });

import express from "express";
import { paymentRecoveryJob } from "./services/paymentRecovery.js";
import cors from "cors";

import { sendEmail } from "./services/emailService.js";
import { protect, optionalAuth, adminOnly } from "./middleware/authMiddleware.js";
import { getPrimaryAdminEmail } from "./config/adminConfig.js";
import productRoutes from "./routes/productRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import { receiveCashfreeWebhook } from "./controllers/orderController.js";
import orderRoutes from "./routes/orderRoutes.js";
import reviewRoutes from "./routes/reviewRoutes.js";
import productReviewRoutes from "./routes/productReviewRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import contactRoutes from "./routes/contactRoutes.js";
import discoverySetRoutes from "./routes/discoverySetRoutes.js";
import { getPublicOffers, validatePromoCode } from "./controllers/offersController.js";
import {
  getPublicPartialBottles,
  getPublicPartialBottle,
} from "./controllers/partialBottleController.js";
import pool from "./config/db.js";
import { ensureAdminSchema } from "./scripts/initAdminDb.js";

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (process.env.NODE_ENV === "production") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});

// Verify and initialize necessary admin schema columns with automatic retry on transient failures
let schemaPromise = null;
let schemaVerified = false;

async function ensureSchemaAvailable() {
  if (schemaVerified) return;
  if (!schemaPromise) {
    schemaPromise = ensureAdminSchema()
      .then(() => {
        schemaVerified = true;
      })
      .catch(async (err) => {
        schemaPromise = null;
        // If DDL failed (e.g. restricted ALTER privileges) but core DB is reachable, allow requests
        try {
          await pool.query("SELECT 1 FROM users LIMIT 1");
          console.warn("Schema auto-migration skipped, core DB is reachable:", err.message);
          schemaVerified = true;
          return;
        } catch {
          throw err;
        }
      });
  }
  return schemaPromise;
}

// Kick off warm-up eagerly without poisoning future requests if boot DB connection blips
ensureSchemaAvailable().catch(() => { });
app.locals.ensureSchemaAvailable = ensureSchemaAvailable;

app.use(async (_req, res, next) => {
  try {
    await ensureSchemaAvailable();
    next();
  } catch (err) {
    console.error("Store availability check failed:", err.message);
    res.status(503).json({
      message: "The store is temporarily unavailable. Please try again shortly.",
    });
  }
});

// Production-ready CORS policy
const allowedOrigins = [
  process.env.FRONTEND_URL,
  process.env.CLIENT_URL,
  "https://thedecantbar.com",
  "https://www.thedecantbar.com",
].filter(Boolean);

const corsOptions = {
  origin: (origin, callback) => {
    // Allow non-browser requests or same-origin requests where origin is undefined
    if (!origin) return callback(null, true);

    const isExplicitMatch = allowedOrigins.includes(origin);
    const isVercelPreview = /^https:\/\/(?:the-?decant-?bar|decantbar)[\w-]*\.vercel\.app$/i.test(origin);

    const isLocalDev =
      process.env.NODE_ENV !== "production" &&
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

    if (isExplicitMatch || isVercelPreview || isLocalDev) {
      callback(null, true);
    } else {
      callback(new Error(`CORS policy blocked access from origin: ${origin}`));
    }
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
};

app.use(cors(corsOptions));

app.get("/api/jobs/payment-recovery", paymentRecoveryJob);

app.post(
  "/api/orders/cashfree-webhook",
  express.raw({ type: "application/json", limit: "256kb" }),
  receiveCashfreeWebhook
);

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));
app.use(express.static(path.resolve(__dirname, "../public")));

app.use("/api/products", productRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/orders", orderRoutes);

// Existing homepage testimonials
app.use("/api/reviews", reviewRoutes);


// New product-specific reviews
app.use("/api/product-reviews", (req, res, next) => {
  console.log("PRODUCT REVIEW MOUNT HIT:", req.method, req.originalUrl);
  next();
});

app.use("/api/product-reviews", productReviewRoutes);

app.use("/api/admin", adminRoutes);
app.use("/api/contact", contactRoutes);
app.use("/api/discovery-sets", discoverySetRoutes);
app.get("/api/offers", getPublicOffers);
app.post("/api/offers/validate-promo", optionalAuth, validatePromoCode);
app.get("/api/partial-bottles", getPublicPartialBottles);
app.get("/api/partial-bottles/:id", getPublicPartialBottle);

app.get("/", (req, res) => {
  res.json({
    message: "TheDecantBar API is running",
  });
});

// Protected diagnostic test-email endpoint (Requires authenticated Administrator)
app.post("/api/test-email", protect, adminOnly, async (req, res) => {
  try {
    const recipient = req.body?.to || getPrimaryAdminEmail();

    const result = await sendEmail({
      to: recipient,
      subject: "The Decant Bar - Admin Email Test",
      html: `
        <div style="background:#11110f;color:#f4efe6;padding:30px;font-family:Arial">
          <h1 style="color:#c6a15b">The Decant Bar</h1>
          <p>Your email integration is working!</p>
          <p>This is an authenticated diagnostic test-email dispatched by an authorized administrator.</p>
        </div>
      `,
      text: "The Decant Bar: Your email integration is working!",
    });

    res.json({
      success: true,
      message: `Email accepted by Resend for ${recipient}`,
      id: result?.id,
    });
  } catch (error) {
    console.error("Test email failed:", error.message);

    res.status(500).json({
      success: false,
      message:
        error.message ||
        "Email test failed. Check your server logs and Resend configuration.",
    });
  }
});

// 404 handler for unknown API routes
app.use("/api", (req, res) => {
  res.status(404).json({
    message: `API endpoint not found: ${req.method} ${req.originalUrl}`,
  });
});

// Global error handler
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error("Express unhandled error:", err);

  const status = err.status || 500;
  const message =
    status >= 500 && process.env.NODE_ENV === "production"
      ? "Internal server error"
      : err.message || "Internal server error";

  res.status(status).json({ message });
});

export default app;
