import express from "express";
import {
  getPublicDiscoverySets,
  getPublicDiscoverySetBySlug,
} from "../controllers/discoverySetController.js";

const router = express.Router();

router.get("/", getPublicDiscoverySets);
router.get("/:slug", getPublicDiscoverySetBySlug);

export default router;
