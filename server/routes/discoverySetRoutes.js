import express from "express";
import {
  getPublicDiscoverySets,
  getPublicDiscoverySetBySlug,
  getDiscoverySetsStorefrontStatus,
} from "../controllers/discoverySetController.js";

const router = express.Router();

router.get("/status", getDiscoverySetsStorefrontStatus);
router.get("/", getPublicDiscoverySets);
router.get("/:slug", getPublicDiscoverySetBySlug);

export default router;
