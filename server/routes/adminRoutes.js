import express from "express";
import {
  getAdminStats,
  getAdminOrders,
  updateOrderStatus,
  initiateAdminRefund,
  collectCodPayment,
  retryAdminOrderEmail,
  getAdminProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  archiveProduct,
  unarchiveProduct,
  getAdminReviews,
  updateVariantStock,
  bulkUpdateAllStock,
  uploadProductImage,
  searchFragranceNoteImages,
  saveFragranceNoteImage,
  getCustomFragranceNotes,
} from "../controllers/adminController.js";
import { updateReview, deleteReview } from "../controllers/reviewController.js";
import { resendOrderConfirmation, checkAdminPayment } from "../controllers/orderController.js";
import {
  getAdminOffers,
  updateAdminOffers,
  getAdminPromoCodes,
  createAdminPromoCode,
  updateAdminPromoCode,
  deleteAdminPromoCode,
} from "../controllers/offersController.js";
import {
  getAdminPartialBottles,
  createAdminPartialBottle,
  updateAdminPartialBottle,
  deleteAdminPartialBottle,
} from "../controllers/partialBottleController.js";
import {
  getAdminDiscoverySets,
  createDiscoverySet,
  updateDiscoverySet,
  deleteDiscoverySet,
  addProductToDiscoverySet,
  removeProductFromDiscoverySet,
  reorderDiscoverySetProducts,
  addDiscoverySetSize,
  updateDiscoverySetSize,
  deleteDiscoverySetSize,
  addDiscoverySetOption,
  updateDiscoverySetOption,
  deleteDiscoverySetOption,
  saveDiscoverySetPricingMatrix,
  addDiscoverySetOptionSizePrice,
  updateDiscoverySetOptionSizePrice,
  deleteDiscoverySetOptionSizePrice,
  updateDiscoverySetsStorefrontStatus,
} from "../controllers/discoverySetController.js";
import { protect, adminOnly } from "../middleware/authMiddleware.js";

const router = express.Router();

// Enforce both authentication AND admin privileges across all admin routes
router.use(protect, adminOnly);

// Dashboard KPI stats
router.get("/stats", getAdminStats);

// Orders management
router.get("/orders", getAdminOrders);
router.post("/orders/:id/check-payment", checkAdminPayment);
router.put("/orders/:id/status", updateOrderStatus);
router.post("/orders/:id/refund", initiateAdminRefund);
router.post("/orders/:id/collect-cod", collectCodPayment);
router.post("/orders/:id/retry-email/:logId", retryAdminOrderEmail);
router.post("/orders/:id/resend-confirmation", resendOrderConfirmation);

// Image Upload
router.post("/upload-image", uploadProductImage);

// Fragrance Note Image Search & Shared Library
router.get("/notes/search-images", searchFragranceNoteImages);
router.post("/notes/save-image", saveFragranceNoteImage);
router.get("/notes", getCustomFragranceNotes);

// Fragrance Products & Decant Variants CRUD
router.get("/products", getAdminProducts);
router.post("/products", createProduct);
router.put("/products/:id/archive", archiveProduct);
router.put("/products/:id/unarchive", unarchiveProduct);
router.put("/products/:id", updateProduct);
router.delete("/products/:id", deleteProduct);

// Decant Variant Stock & Restock Operations
router.put("/variants/:id/stock", updateVariantStock);
router.post("/variants/bulk-stock", bulkUpdateAllStock);

// Review Moderation
router.get("/reviews", getAdminReviews);
router.put("/reviews/:id", updateReview);
router.delete("/reviews/:id", deleteReview);

// Store Offers & Top Banner Management
router.get("/offers", getAdminOffers);
router.put("/offers", updateAdminOffers);

// Promo / Discount Coupons Management
router.get("/promo-codes", getAdminPromoCodes);
router.post("/promo-codes", createAdminPromoCode);
router.put("/promo-codes/:id", updateAdminPromoCode);
router.delete("/promo-codes/:id", deleteAdminPromoCode);

// Partial / Leftover Bottles Management
router.get("/partial-bottles", getAdminPartialBottles);
router.post("/partial-bottles", createAdminPartialBottle);
router.put("/partial-bottles/:id", updateAdminPartialBottle);
router.delete("/partial-bottles/:id", deleteAdminPartialBottle);

// Discovery Sets Management
router.get("/discovery-sets", getAdminDiscoverySets);
router.put("/discovery-sets/storefront-status", updateDiscoverySetsStorefrontStatus);
router.post("/discovery-sets", createDiscoverySet);
router.put("/discovery-sets/:id", updateDiscoverySet);
router.delete("/discovery-sets/:id", deleteDiscoverySet);
router.post("/discovery-sets/:id/products", addProductToDiscoverySet);
router.delete("/discovery-sets/:id/products/:productId", removeProductFromDiscoverySet);
router.put("/discovery-sets/:id/products/reorder", reorderDiscoverySetProducts);
router.post("/discovery-sets/:id/sizes", addDiscoverySetSize);
router.put("/discovery-sets/:id/sizes/:sizeId", updateDiscoverySetSize);
router.delete("/discovery-sets/:id/sizes/:sizeId", deleteDiscoverySetSize);
router.post("/discovery-sets/:id/options", addDiscoverySetOption);
router.put("/discovery-sets/:id/options/:optionId", updateDiscoverySetOption);
router.delete("/discovery-sets/:id/options/:optionId", deleteDiscoverySetOption);
router.put("/discovery-sets/:id/pricing-matrix", saveDiscoverySetPricingMatrix);
router.post("/discovery-sets/:id/options/:optionId/sizes", addDiscoverySetOptionSizePrice);
router.put("/discovery-sets/:id/options/:optionId/sizes/:pricingId", updateDiscoverySetOptionSizePrice);
router.delete("/discovery-sets/:id/options/:optionId/sizes/:pricingId", deleteDiscoverySetOptionSizePrice);

export default router;
