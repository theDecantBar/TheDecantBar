import {
  listPublicPartialBottles,
  getPublicPartialBottleById,
  listAdminPartialBottles,
  createPartialBottle,
  updatePartialBottle,
  deletePartialBottle,
} from "../services/partialBottleService.js";

// @desc    Get active partial / leftover bottles for public storefront
// @route   GET /api/partial-bottles
// @access  Public
export async function getPublicPartialBottles(_req, res) {
  try {
    const items = await listPublicPartialBottles();
    res.json(items);
  } catch (err) {
    console.error("Failed to fetch partial bottles:", err.message);
    res.status(500).json({ message: "Unable to load partial bottles." });
  }
}

// @desc    Get a single active partial bottle with full fragrance details
// @route   GET /api/partial-bottles/:id
// @access  Public
export async function getPublicPartialBottle(req, res) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(404).json({ message: "Partial bottle not found." });
    }
    const item = await getPublicPartialBottleById(id);
    if (!item) {
      return res.status(404).json({ message: "Partial bottle not found." });
    }
    res.json(item);
  } catch (err) {
    console.error("Failed to fetch partial bottle detail:", err.message);
    res.status(500).json({ message: "Unable to load partial bottle details." });
  }
}

// @desc    Get all partial bottles for Admin management
// @route   GET /api/admin/partial-bottles
// @access  Private/Admin
export async function getAdminPartialBottles(_req, res) {
  try {
    const items = await listAdminPartialBottles();
    res.json(items);
  } catch (err) {
    console.error("Failed to load admin partial bottles:", err.message);
    res.status(500).json({ message: "Unable to load partial bottles." });
  }
}

// @desc    Create a partial bottle entry
// @route   POST /api/admin/partial-bottles
// @access  Private/Admin
export async function createAdminPartialBottle(req, res) {
  try {
    const item = await createPartialBottle(req.body || {});
    res.status(201).json({
      message: `Added partial bottle "${item.name}" (${item.remainingMl}ml/${item.totalMl}ml).`,
      item,
    });
  } catch (err) {
    res.status(400).json({ message: err.message || "Failed to add partial bottle." });
  }
}

// @desc    Update a partial bottle entry
// @route   PUT /api/admin/partial-bottles/:id
// @access  Private/Admin
export async function updateAdminPartialBottle(req, res) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ message: "Invalid partial bottle ID." });
    }
    const item = await updatePartialBottle(id, req.body || {});
    res.json({
      message: `Updated partial bottle "${item.name}".`,
      item,
    });
  } catch (err) {
    res.status(400).json({ message: err.message || "Failed to update partial bottle." });
  }
}

// @desc    Delete a partial bottle entry
// @route   DELETE /api/admin/partial-bottles/:id
// @access  Private/Admin
export async function deleteAdminPartialBottle(req, res) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ message: "Invalid partial bottle ID." });
    }
    await deletePartialBottle(id);
    res.json({ message: "Partial bottle deleted." });
  } catch (err) {
    res.status(400).json({ message: err.message || "Failed to delete partial bottle." });
  }
}
