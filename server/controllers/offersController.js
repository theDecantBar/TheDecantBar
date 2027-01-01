import pool from "../config/db.js";
import { getOffersConfig, saveOffersConfig } from "../services/offersService.js";
import {
  listPromoCodes,
  createPromoCode,
  updatePromoCode,
  deletePromoCode,
  evaluatePromoCode,
} from "../services/promoService.js";

// @desc    Get active store offers and shipping/discount rules
// @route   GET /api/offers
// @access  Public
export async function getPublicOffers(_req, res) {
  try {
    const config = await getOffersConfig();
    res.json({
      ...config,
      banners: config.banners.filter((b) => b.active !== false),
    });
  } catch (err) {
    console.error("Failed to fetch public offers:", err.message);
    res.status(500).json({ message: "Unable to load store offers." });
  }
}

// @desc    Validate a promo code against cart subtotal at Checkout
// @route   POST /api/offers/validate-promo
// @access  Public / Optional Auth
export async function validatePromoCode(req, res) {
  try {
    const { code, subtotal, email } = req.body || {};
    const numericSubtotal = Number(subtotal);
    if (!Number.isFinite(numericSubtotal) || numericSubtotal <= 0) {
      return res.status(400).json({ message: "Cart subtotal must be greater than ₹0." });
    }

    const offers = await getOffersConfig();
    const discActive = Boolean(offers.discountActive);
    const discPct = Number(offers.discountPercent ?? 0);
    const discMin = Number(offers.discountMinSubtotal ?? 999);
    const autoDiscount =
      discActive && discPct > 0 && numericSubtotal >= discMin
        ? Math.round(numericSubtotal * (discPct / 100))
        : 0;

    const evaluated = await evaluatePromoCode(pool, {
      code,
      subtotal: numericSubtotal,
      autoDiscount,
      userId: req.user?.id || null,
      customerEmail: email || req.user?.email || null,
      lockForUpdate: false,
    });

    const freeThreshold = Number(offers.freeShippingThreshold ?? 499);
    const stdFee = Number(offers.standardShippingFee ?? 80);
    const shippingFee = numericSubtotal >= freeThreshold ? 0 : stdFee;
    const finalTotal = Math.max(0, numericSubtotal - evaluated.totalDiscount + shippingFee);

    return res.json({
      valid: true,
      promo: {
        ...evaluated,
        shippingFee,
        finalTotal,
      },
      message: `Promo code "${evaluated.code}" applied! You save ₹${evaluated.promoDiscount}.`,
    });
  } catch (err) {
    return res.status(400).json({ message: err.message || "Invalid promo code." });
  }
}

// @desc    Get full store offers config for Admin management
// @route   GET /api/admin/offers
// @access  Private/Admin
export async function getAdminOffers(_req, res) {
  try {
    const config = await getOffersConfig({ bypassCache: true });
    res.json(config);
  } catch (err) {
    console.error("Failed to fetch admin offers:", err.message);
    res.status(500).json({ message: "Unable to load offers configuration." });
  }
}

// @desc    Update store offers config and sliding banners
// @route   PUT /api/admin/offers
// @access  Private/Admin
export async function updateAdminOffers(req, res) {
  try {
    const saved = await saveOffersConfig(req.body || {});
    res.json({
      message: "Store offers updated and published successfully.",
      config: saved,
    });
  } catch (err) {
    console.error("Failed to update admin offers:", err.message);
    res.status(500).json({ message: "Failed to save store offers." });
  }
}

// @desc    List all promo codes
// @route   GET /api/admin/promo-codes
// @access  Private/Admin
export async function getAdminPromoCodes(_req, res) {
  try {
    const codes = await listPromoCodes();
    res.json(codes);
  } catch (err) {
    console.error("Failed to load promo codes:", err.message);
    res.status(500).json({ message: "Unable to load promo codes." });
  }
}

// @desc    Create a new promo code
// @route   POST /api/admin/promo-codes
// @access  Private/Admin
export async function createAdminPromoCode(req, res) {
  try {
    const promo = await createPromoCode(req.body || {});
    res.status(201).json({ message: `Promo code "${promo.code}" created.`, promo });
  } catch (err) {
    res.status(400).json({ message: err.message || "Failed to create promo code." });
  }
}

// @desc    Update an existing promo code
// @route   PUT /api/admin/promo-codes/:id
// @access  Private/Admin
export async function updateAdminPromoCode(req, res) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ message: "Invalid promo code ID." });
    }
    const promo = await updatePromoCode(id, req.body || {});
    res.json({ message: `Promo code "${promo.code}" updated.`, promo });
  } catch (err) {
    res.status(400).json({ message: err.message || "Failed to update promo code." });
  }
}

// @desc    Delete a promo code
// @route   DELETE /api/admin/promo-codes/:id
// @access  Private/Admin
export async function deleteAdminPromoCode(req, res) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ message: "Invalid promo code ID." });
    }
    await deletePromoCode(id);
    res.json({ message: "Promo code deleted." });
  } catch (err) {
    res.status(400).json({ message: err.message || "Failed to delete promo code." });
  }
}

