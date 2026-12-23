import { useState, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  Boxes,
  AlertTriangle,
  XCircle,
  CheckCircle2,
  Search,
  Minus,
  Plus,
  ArrowDownRight,
  RefreshCw,
  ExternalLink,
  DollarSign,
  Package,
  PackageX,
  Archive,
  ArchiveRestore,
  History,
  MessageCircle,
  Droplets,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { formatVariantLabel, getVariantTypeLabel, normalizeVariantType } from "../../utils/variantUtils";
import {
  fetchAdminProducts,
  updateAdminVariantStock,
  bulkUpdateAllAdminStock,
  setAdminProductArchiveStatus,
} from "../../services/adminApi";
import { invalidateProductsCache } from "../../services/api";

export default function AdminInventory() {
  const { token } = useAuth();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [draftStock, setDraftStock] = useState({});
  const [modalLoading, setModalLoading] = useState(false);
  const [confirmModal, setConfirmModal] = useState({
    isOpen: false,
    title: "",
    message: "",
    productName: "",
    sizeMl: "",
    currentStock: 0,
    addedStock: 0,
    targetStock: 0,
    variantId: null,
    productId: null,
    isBulkAll: false,
    isOutOfStock: false,
    isArchiveAction: false,
    targetArchived: false,
  });

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState("all"); // 'all' | 'low' | 'out' | 'healthy'

  // Offline Sale Quick Deduct Form State
  const [selectedProductId, setSelectedProductId] = useState("");
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const [deductQty, setDeductQty] = useState(1);
  const [channel, setChannel] = useState("WhatsApp");
  const [customerNote, setCustomerNote] = useState("");
  const [deducting, setDeducting] = useState(false);

  // Offline activity log (stored in localStorage for persistence)
  const [recentDeductions, setRecentDeductions] = useState(() => {
    try {
      const saved = localStorage.getItem("tdb_manual_deductions");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const refreshInventory = async () => {
    setLoading(true);
    try {
      const data = await fetchAdminProducts(token);
      setProducts(Array.isArray(data) ? data : []);
    } catch (err) {
      setFeedback({ type: "error", message: err.message || "Failed to load inventory" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let ignore = false;
    async function loadData() {
      try {
        const data = await fetchAdminProducts(token);
        if (!ignore) {
          setProducts(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        if (!ignore) {
          setFeedback({ type: "error", message: err.message || "Failed to load inventory" });
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    }

    if (token) {
      loadData();
    }

    return () => {
      ignore = true;
    };
  }, [token]);

  // Save deductions log
  const logDeduction = (entry) => {
    const updated = [entry, ...recentDeductions].slice(0, 15);
    setRecentDeductions(updated);
    try {
      localStorage.setItem("tdb_manual_deductions", JSON.stringify(updated));
    } catch {
      // ignore
    }
  };

  // Flatten products into variant rows for the inventory matrix
  const inventoryRows = useMemo(() => {
    const rows = [];
    products.forEach((p) => {
      (p.variants || []).forEach((v) => {
        rows.push({
          productId: p.id,
          productName: p.name,
          category: p.category || "Fragrance",
          gender: p.gender || "Unisex",
          imageUrl: p.image_url,
          isArchived: Boolean(p.is_archived),
          archivedAt: p.archived_at || null,
          variantId: v.id,
          sizeMl: v.size_ml,
          variantType: normalizeVariantType(v.variant_type),
          price: Number(v.price) || 0,
          stock: Number(v.stock) || 0,
          active: v.active !== false,
        });
      });
    });
    return rows;
  }, [products]);

  // Aggregate stats (active non-archived variants counted separately from archived)
  const stats = useMemo(() => {
    let activeCount = 0;
    let archivedCount = 0;
    let totalUnits = 0;
    let lowCount = 0;
    let outCount = 0;
    let healthyCount = 0;
    let totalVal = 0;

    inventoryRows.forEach((r) => {
      if (r.isArchived) {
        archivedCount += 1;
        return;
      }
      activeCount += 1;
      totalUnits += r.stock;
      totalVal += r.stock * r.price;
      if (r.stock <= 0) {
        outCount += 1;
      } else if (r.stock <= 5) {
        lowCount += 1;
      } else {
        healthyCount += 1;
      }
    });

    return { activeCount, archivedCount, totalUnits, lowCount, outCount, healthyCount, totalVal };
  }, [inventoryRows]);

  // Filtered rows
  const filteredRows = useMemo(() => {
    return inventoryRows.filter((row) => {
      const matchesSearch =
        row.productName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        row.category.toLowerCase().includes(searchQuery.toLowerCase()) ||
        `${row.sizeMl}ml`.toLowerCase().includes(searchQuery.toLowerCase()) ||
        getVariantTypeLabel(row.variantType).toLowerCase().includes(searchQuery.toLowerCase());

      if (!matchesSearch) return false;

      if (activeTab === "archived") return row.isArchived;
      if (row.isArchived) return false;

      if (activeTab === "low") return row.stock > 0 && row.stock <= 5;
      if (activeTab === "out") return row.stock <= 0;
      if (activeTab === "healthy") return row.stock > 5;
      return true;
    });
  }, [inventoryRows, searchQuery, activeTab]);

  // Selected product & variant for quick deduction
  const activeProduct = useMemo(
    () => products.find((p) => String(p.id) === String(selectedProductId)),
    [products, selectedProductId]
  );

  const activeVariant = useMemo(
    () => activeProduct?.variants?.find((v) => String(v.id) === String(selectedVariantId)),
    [activeProduct, selectedVariantId]
  );

  const [requireConfirmSingle] = useState(true);

  // Safe Stock Change Requester (routes through confirmation popup)
  const requestStockChange = (row, delta) => {
    const current = Number(row.stock) || 0;
    const target = Math.max(0, current + delta);

    if (delta < 0 && current <= 0) return;

    // Optional direct mode for single clicks if owner unchecks confirmation
    if (!requireConfirmSingle && Math.abs(delta) === 1) {
      handleStockUpdate(row.variantId, target, row.productName, row.sizeMl);
      return;
    }

    const actionText = delta > 0 ? `Add +${delta}` : `Deduct ${Math.abs(delta)}`;
    const amountLabel = Math.abs(delta) === 1 ? "1 bottle" : `${Math.abs(delta)} bottles`;

    setConfirmModal({
      isOpen: true,
      title: delta > 0 ? `Confirm ${actionText} Bottles` : `Confirm Deducting ${amountLabel}`,
      message: `Do you want to ${delta > 0 ? "add" : "deduct"} ${amountLabel} of ${row.productName} (${row.sizeMl}ml)?`,
      productName: row.productName,
      sizeMl: row.sizeMl,
      currentStock: current,
      addedStock: delta,
      targetStock: target,
      variantId: row.variantId,
      isBulkAll: false,
      isOutOfStock: false,
    });
  };

  // Mark individual variant Out of Stock (sets stock = 0 via confirmation dialog)
  const requestOutOfStock = (row) => {
    if (updatingId === row.variantId || row.stock <= 0) return;
    const sizeLabel = `${row.sizeMl}ml`;
    setConfirmModal({
      isOpen: true,
      title: "Mark Variant Out of Stock",
      message: `Are you sure you want to mark ${row.productName} – ${sizeLabel} as Out of Stock?`,
      productName: row.productName,
      sizeMl: row.sizeMl,
      currentStock: Number(row.stock) || 0,
      addedStock: -(Number(row.stock) || 0),
      targetStock: 0,
      variantId: row.variantId,
      isBulkAll: false,
      isOutOfStock: true,
      isArchiveAction: false,
    });
  };

  // Request product-level Archive or Unarchive (affects ALL variants of the product)
  const requestArchiveToggle = (row, shouldArchive) => {
    if (modalLoading) return;
    setConfirmModal({
      isOpen: true,
      title: shouldArchive ? `Archive ${row.productName}?` : `Unarchive ${row.productName}?`,
      message: shouldArchive
        ? `Archiving "${row.productName}" will hide the entire perfume and ALL of its size variants from the customer-facing website. Existing records, images, prices, and stock quantities will be preserved.`
        : `Unarchiving "${row.productName}" will make it visible on the customer-facing website again with its existing details, images, prices, and current stock (no stock will be added automatically).`,
      productName: row.productName,
      sizeMl: row.sizeMl,
      productId: row.productId,
      variantId: null,
      isBulkAll: false,
      isOutOfStock: false,
      isArchiveAction: true,
      targetArchived: shouldArchive,
    });
  };

  // Quick Inline Stock Update Handler
  const handleStockUpdate = async (
    variantId,
    newStock,
    productName = "",
    sizeMl = "",
    { isOutOfStock = false } = {}
  ) => {
    if (updatingId === variantId) return;
    const cleanStock = Math.max(0, parseInt(newStock, 10) || 0);
    setUpdatingId(variantId);
    try {
      await updateAdminVariantStock(token, variantId, { stock: cleanStock });
      invalidateProductsCache();
      setProducts((prev) =>
        prev.map((p) => ({
          ...p,
          variants: (p.variants || []).map((v) =>
            String(v.id) === String(variantId) ? { ...v, stock: cleanStock } : v
          ),
        }))
      );
      setDraftStock((prev) => {
        const next = { ...prev };
        delete next[String(variantId)];
        return next;
      });
      const label = productName ? `${productName} – ${sizeMl}ml` : "Bottle variant";
      setFeedback({
        type: "success",
        message: isOutOfStock
          ? `${label} marked as Out of Stock.`
          : `✓ ${productName ? `${productName} (${sizeMl}ml)` : "Bottle variant"} updated to ${cleanStock} bottles in database.`,
      });
      setTimeout(() => setFeedback(null), 4000);
    } catch (err) {
      setFeedback({ type: "error", message: err.message || "Failed to update stock" });
      setTimeout(() => setFeedback(null), 5000);
    } finally {
      setUpdatingId(null);
    }
  };

  // Safe Confirmation Restock Handler
  const handleConfirmRestock = async () => {
    if (!confirmModal.isOpen || modalLoading) return;
    setModalLoading(true);
    try {
      if (confirmModal.isArchiveAction) {
        const res = await setAdminProductArchiveStatus(
          token,
          confirmModal.productId,
          confirmModal.targetArchived
        );
        invalidateProductsCache();
        setProducts((prev) =>
          prev.map((p) =>
            String(p.id) === String(confirmModal.productId)
              ? {
                  ...p,
                  is_archived: confirmModal.targetArchived,
                  archived_at: res?.product?.archived_at ?? (confirmModal.targetArchived ? new Date().toISOString() : null),
                }
              : p
          )
        );
        setFeedback({
          type: "success",
          message:
            res?.message ||
            (confirmModal.targetArchived
              ? `"${confirmModal.productName}" archived and hidden from storefront.`
              : `"${confirmModal.productName}" unarchived and restored to storefront.`),
        });
        setTimeout(() => setFeedback(null), 5000);
      } else if (confirmModal.isBulkAll) {
        await bulkUpdateAllAdminStock(token, confirmModal.targetStock || 10);
        invalidateProductsCache();
        await refreshInventory();
        setFeedback({
          type: "success",
          message: `✓ Successfully set stock to ${confirmModal.targetStock || 10} units for all 323 bottles in the live database!`,
        });
        setTimeout(() => setFeedback(null), 5000);
      } else {
        await handleStockUpdate(
          confirmModal.variantId,
          confirmModal.targetStock,
          confirmModal.productName,
          confirmModal.sizeMl,
          { isOutOfStock: Boolean(confirmModal.isOutOfStock) }
        );
      }
      setConfirmModal({ isOpen: false });
    } catch (err) {
      setFeedback({ type: "error", message: err.message || "Failed to complete restock operation" });
    } finally {
      setModalLoading(false);
    }
  };

  // Quick Offline Sale Deduction Handler
  const handleRecordOfflineSale = async (e) => {
    e.preventDefault();
    if (!activeVariant) {
      setFeedback({ type: "error", message: "Please select both a perfume and a decant size." });
      return;
    }

    const currentStock = Number(activeVariant.stock) || 0;
    const qtyToDeduct = Math.max(1, parseInt(deductQty, 10) || 1);
    const newStock = Math.max(0, currentStock - qtyToDeduct);

    setDeducting(true);
    try {
      await updateAdminVariantStock(token, activeVariant.id, { stock: newStock });
      invalidateProductsCache();

      // Update state
      setProducts((prev) =>
        prev.map((p) => ({
          ...p,
          variants: (p.variants || []).map((v) =>
            v.id === activeVariant.id ? { ...v, stock: newStock } : v
          ),
        }))
      );

      // Log activity
      logDeduction({
        id: Date.now(),
        productName: activeProduct.name,
        sizeMl: activeVariant.size_ml,
        deducted: qtyToDeduct,
        remainingStock: newStock,
        channel,
        customerNote: customerNote.trim() || "Manual offline purchase",
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      });

      setFeedback({
        type: "success",
        message: `✓ Deducted ${qtyToDeduct} bottle(s) of ${activeProduct.name} (${activeVariant.size_ml}ml). Remaining stock: ${newStock}`,
      });
      setCustomerNote("");
      setTimeout(() => setFeedback(null), 5000);
    } catch (err) {
      setFeedback({ type: "error", message: err.message || "Failed to record offline sale" });
    } finally {
      setDeducting(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <div className="flex items-center gap-2.5 text-xs uppercase tracking-[0.2em] text-[#c6a15b]">
            <Boxes size={16} />
            <span>Inventory Operations Hub</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-medium text-[#f4efe6] mt-1">
            Stock Management & Alert Center
          </h1>
          <p className="text-xs sm:text-sm text-[#c5c1b9] mt-1">
            Monitor real-time bottle quantities, act on low-stock alerts, and deduct items for WhatsApp/offline sales.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() =>
              setConfirmModal({
                isOpen: true,
                isBulkAll: true,
                title: "Confirm Catalog-Wide Restock (Set All to 10)",
                targetStock: 10,
              })
            }
            className="flex items-center gap-2 px-3.5 py-2 border border-[#c6a15b]/40 bg-[#c6a15b]/10 hover:bg-[#c6a15b]/20 text-xs font-semibold uppercase tracking-wider text-[#d8c08a] transition cursor-pointer rounded-xl"
          >
            <Boxes size={14} />
            Restock All to 10
          </button>
          <button
            type="button"
            onClick={refreshInventory}
            disabled={loading}
            className="flex items-center gap-2 px-3.5 py-2 border border-white/15 bg-[#171715] hover:border-[#c6a15b] text-xs font-semibold uppercase tracking-wider text-[#f4efe6] transition cursor-pointer rounded-xl"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
          <Link
            to="/admin/products"
            className="flex items-center gap-2 px-3.5 py-2 border border-[#c6a15b] bg-[#c6a15b]/10 hover:bg-[#c6a15b] hover:text-[#11110f] text-xs font-semibold uppercase tracking-wider text-[#c6a15b] transition cursor-pointer rounded-xl"
          >
            <Package size={14} />
            Full Catalog
          </Link>
        </div>
      </div>

      {/* Global Feedback Banner */}
      {feedback && (
        <div
          className={`p-4 text-xs flex items-center justify-between border rounded-2xl transition-all ${
            feedback.type === "success"
              ? "bg-[#c6a15b]/10 border-[#c6a15b]/40 text-[#d8c08a]"
              : "bg-[#1a1612] border-[#b8845a]/40 text-[#eadbc8]"
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-white/60 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Key Stock Performance Indicators (KPI Cards - 6 Core Metrics) */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
        {/* 1. Total Fragrances in Catalog */}
        <div className="bg-[#171715] border border-white/10 p-4 rounded-2xl">
          <div className="flex items-center justify-between text-xs text-[#c5c1b9]">
            <span className="uppercase tracking-wider text-[10px]">Total Perfumes</span>
            <Droplets size={15} className="text-[#c6a15b]" />
          </div>
          <p className="text-xl font-bold font-display text-[#f4efe6] mt-2">
            {products.length}
          </p>
          <p className="text-[10px] text-[#8e8a82] mt-0.5">Catalog Fragrances</p>
        </div>

        {/* 2. Total Decant Bottle Sizes */}
        <div className="bg-[#171715] border border-white/10 p-4 rounded-2xl">
          <div className="flex items-center justify-between text-xs text-[#c5c1b9]">
            <span className="uppercase tracking-wider text-[10px]">Decant Sizes</span>
            <Boxes size={15} className="text-[#c6a15b]" />
          </div>
          <p className="text-xl font-bold font-display text-[#f4efe6] mt-2">
            {inventoryRows.length}
          </p>
          <p className="text-[10px] text-[#8e8a82] mt-0.5">Active Bottle Variants</p>
        </div>

        {/* 3. Total Stock */}
        <div className="bg-[#171715] border border-white/10 p-4 rounded-2xl">
          <div className="flex items-center justify-between text-xs text-[#c5c1b9]">
            <span className="uppercase tracking-wider text-[10px]">Total Stock</span>
            <Package size={15} className="text-[#c6a15b]" />
          </div>
          <p className="text-xl font-bold font-display text-[#f4efe6] mt-2">
            {stats.totalUnits.toLocaleString()}
          </p>
          <p className="text-[10px] text-[#8e8a82] mt-0.5">Total Decant Units</p>
        </div>

        {/* 4. Low Stock Alerts */}
        <div
          onClick={() => setActiveTab("low")}
          className={`bg-[#171715] border p-4 rounded-2xl transition cursor-pointer ${
            activeTab === "low" ? "border-amber-500 bg-amber-950/20" : "border-amber-500/30 hover:border-amber-500/60"
          }`}
        >
          <div className="flex items-center justify-between text-xs text-amber-400">
            <span className="uppercase tracking-wider text-[10px] font-semibold">Low Stock</span>
            <AlertTriangle size={15} />
          </div>
          <p className="text-xl font-bold font-display text-amber-400 mt-2">
            {stats.lowCount}
          </p>
          <p className="text-[10px] text-amber-400/70 mt-0.5">≤ 5 bottles remaining</p>
        </div>

        {/* 5. Out of Stock */}
        <div
          onClick={() => setActiveTab("out")}
          className={`bg-[#171715] border p-4 rounded-2xl transition cursor-pointer ${
            activeTab === "out" ? "border-[#b8845a] bg-[#1a1612]" : "border-[#b8845a]/35 hover:border-[#b8845a]/70"
          }`}
        >
          <div className="flex items-center justify-between text-xs text-[#d49a6a]">
            <span className="uppercase tracking-wider text-[10px] font-semibold">Sold Out</span>
            <XCircle size={15} />
          </div>
          <p className="text-xl font-bold font-display text-[#d49a6a] mt-2">
            {stats.outCount}
          </p>
          <p className="text-[10px] text-[#d49a6a]/70 mt-0.5">Out of stock</p>
        </div>

        {/* 6. Inventory Value */}
        <div className="bg-[#171715] border border-white/10 p-4 rounded-2xl">
          <div className="flex items-center justify-between text-xs text-[#c5c1b9]">
            <span className="uppercase tracking-wider text-[10px]">Stock Value</span>
            <DollarSign size={15} className="text-[#c6a15b]" />
          </div>
          <p className="text-xl font-bold font-display text-[#f4efe6] mt-2 truncate">
            ₹{stats.totalVal.toLocaleString()}
          </p>
          <p className="text-[10px] text-[#8e8a82] mt-0.5">Retail Inventory Value</p>
        </div>
      </div>

      {/* Main Section: Quick Deductor + Activity Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Quick Offline Sale Deductor (2 Cols) */}
        <div className="lg:col-span-2 bg-[#171715] border border-[#c6a15b]/30 p-6 rounded-2xl relative overflow-hidden">
          <div className="absolute top-0 right-0 h-28 w-28 bg-[#c6a15b]/5 rounded-bl-full pointer-events-none" />

          <div className="flex items-center gap-2.5 text-xs uppercase tracking-[0.2em] text-[#c6a15b] font-medium">
            <ArrowDownRight size={18} />
            <span>Fast Offline / WhatsApp Sale Deductor</span>
          </div>
          <p className="text-xs text-[#c5c1b9] mt-1">
            Sold a decant in person, through WhatsApp, or Instagram DM? Deduct it here in 1-click so your website inventory updates immediately.
          </p>

          <form onSubmit={handleRecordOfflineSale} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Perfume Picker */}
              <div>
                <label className="block text-xs uppercase tracking-wider text-[#8e8a82] mb-1.5 font-medium">
                  Select Perfume
                </label>
                <select
                  value={selectedProductId}
                  onChange={(e) => {
                    setSelectedProductId(e.target.value);
                    const p = products.find((prod) => String(prod.id) === e.target.value);
                    setSelectedVariantId(p?.variants?.[0]?.id ? String(p.variants[0].id) : "");
                  }}
                  className="w-full h-11 px-3 rounded-xl bg-[#11110f] border border-white/15 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none cursor-pointer"
                  required
                >
                  <option value="">-- Choose Fragrance --</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.category || "Fragrance"})
                    </option>
                  ))}
                </select>
              </div>

              {/* Decant Size Picker */}
              <div>
                <label className="block text-xs uppercase tracking-wider text-[#8e8a82] mb-1.5 font-medium">
                  Select Decant Size
                </label>
                <select
                  value={selectedVariantId}
                  onChange={(e) => setSelectedVariantId(e.target.value)}
                  disabled={!activeProduct}
                  className="w-full h-11 px-3 rounded-xl bg-[#11110f] border border-white/15 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none cursor-pointer disabled:opacity-40"
                  required
                >
                  <option value="">-- Choose Size --</option>
                  {activeProduct?.variants?.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.size_ml} ml · ₹{v.price} (Current Stock: {v.stock} left)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Current Stock Preview Info Box */}
            {activeVariant && (
              <div className="p-3 bg-[#11110f] border border-white/10 rounded-xl flex items-center justify-between text-xs">
                <div>
                  <span className="text-[#8e8a82]">Current Stock for {activeProduct?.name} ({activeVariant.size_ml}ml):</span>{" "}
                  <strong className="text-[#f4efe6] font-semibold">{activeVariant.stock} bottles</strong>
                </div>
                <div>
                  {activeVariant.stock <= 0 ? (
                    <span className="text-[#d49a6a] font-bold uppercase tracking-wider text-[10px]">Sold Out</span>
                  ) : activeVariant.stock <= 5 ? (
                    <span className="text-amber-400 font-bold uppercase tracking-wider text-[10px]">Low Stock</span>
                  ) : (
                    <span className="text-[#d8c08a] font-semibold uppercase tracking-wider text-[10px]">In Stock</span>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* Quantity to Deduct */}
              <div>
                <label className="block text-xs uppercase tracking-wider text-[#8e8a82] mb-1.5 font-medium">
                  Quantity Sold
                </label>
                <div className="flex h-11 items-center border border-white/15 bg-[#11110f] rounded-xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setDeductQty((q) => Math.max(1, q - 1))}
                    className="w-10 h-full flex items-center justify-center text-[#c5c1b9] hover:text-[#c6a15b] cursor-pointer"
                  >
                    <Minus size={14} />
                  </button>
                  <input
                    type="number"
                    min="1"
                    max={activeVariant?.stock || 99}
                    value={deductQty}
                    onChange={(e) => setDeductQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="w-full text-center bg-transparent text-sm font-semibold text-[#f4efe6] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setDeductQty((q) => q + 1)}
                    className="w-10 h-full flex items-center justify-center text-[#c5c1b9] hover:text-[#c6a15b] cursor-pointer"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>

              {/* Channel */}
              <div>
                <label className="block text-xs uppercase tracking-wider text-[#8e8a82] mb-1.5 font-medium">
                  Sales Channel
                </label>
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[#11110f] border border-white/15 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none cursor-pointer"
                >
                  <option value="WhatsApp">WhatsApp Order</option>
                  <option value="Instagram">Instagram DM</option>
                  <option value="Walk-in">Walk-in / Cash</option>
                  <option value="Phone Call">Direct Phone Call</option>
                  <option value="Sample / Tester">Sample / Personal Use</option>
                </select>
              </div>

              {/* Note / Customer Name */}
              <div>
                <label className="block text-xs uppercase tracking-wider text-[#8e8a82] mb-1.5 font-medium">
                  Buyer Note (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Aman, Delhi"
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[#11110f] border border-white/15 text-xs text-[#f4efe6] placeholder-[#8e8a82]/50 focus:border-[#c6a15b] focus:outline-none"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={deducting || !activeVariant}
                className="w-full sm:w-auto px-6 h-11 rounded-xl bg-[#c6a15b] hover:bg-[#d8c08a] text-[#11110f] text-xs uppercase tracking-[0.2em] font-semibold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {deducting ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" />
                    Recording Sale...
                  </>
                ) : (
                  <>
                    <ArrowDownRight size={15} />
                    Record Sale & Deduct {deductQty} Bottle(s)
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Activity Feed: Recent Manual Deductions (1 Col) */}
        <div className="bg-[#171715] border border-white/10 p-5 rounded-2xl flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-white/10">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-[#c6a15b] font-medium">
              <History size={15} />
              <span>Manual Deductions Log</span>
            </div>
            {recentDeductions.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setRecentDeductions([]);
                  localStorage.removeItem("tdb_manual_deductions");
                }}
                className="text-[10px] text-[#8e8a82] hover:text-white"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto max-h-[300px] mt-3 space-y-2.5 pr-1 text-xs">
            {recentDeductions.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 text-[#8e8a82]">
                <MessageCircle size={28} className="stroke-[1.2] opacity-40 mb-2" />
                <p>No offline deductions recorded yet today.</p>
                <p className="text-[11px] mt-1 text-[#8e8a82]/70">
                  Deducting an item will log the time and channel here.
                </p>
              </div>
            ) : (
              recentDeductions.map((item) => (
                <div
                  key={item.id}
                  className="p-2.5 bg-[#11110f] border border-white/5 rounded-xl text-left space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#f4efe6] truncate max-w-[170px]">
                      {item.productName} ({item.sizeMl}ml)
                    </span>
                    <span className="text-[10px] text-[#8e8a82]">{item.timestamp}</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-amber-400 font-medium">
                      -{item.deducted} bottle ({item.channel})
                    </span>
                    <span className="text-[#8e8a82]">Left: {item.remainingStock}</span>
                  </div>
                  {item.customerNote && (
                    <p className="text-[10px] text-[#8e8a82]/80 italic truncate">
                      &quot;{item.customerNote}&quot;
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Interactive Inventory Master Table */}
      <div className="bg-[#171715] border border-white/10 rounded-2xl overflow-hidden">
        {/* Table Controls & Tabs */}
        <div className="p-4 sm:p-5 border-b border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          {/* Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab("all")}
              className={`px-3 py-1.5 text-xs font-semibold uppercase tracking-wider rounded-xl transition cursor-pointer ${
                activeTab === "all"
                  ? "bg-[#c6a15b] text-[#11110f]"
                  : "bg-white/5 text-[#c5c1b9] hover:bg-white/10"
              }`}
            >
              All Variants ({stats.activeCount})
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("low")}
              className={`px-3 py-1.5 text-xs font-semibold uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-1.5 ${
                activeTab === "low"
                  ? "bg-amber-500 text-black"
                  : "bg-amber-500/10 text-amber-400 hover:bg-amber-500/20"
              }`}
            >
              <AlertTriangle size={13} />
              Low Stock (≤ 5) ({stats.lowCount})
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("out")}
              className={`px-3 py-1.5 text-xs font-semibold uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-1.5 ${
                activeTab === "out"
                  ? "bg-[#d49a6a] text-[#11110f]"
                  : "bg-[#b8845a]/15 text-[#d49a6a] hover:bg-[#b8845a]/25"
              }`}
            >
              <XCircle size={13} />
              Sold Out (0) ({stats.outCount})
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("healthy")}
              className={`px-3 py-1.5 text-xs font-semibold uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-1.5 ${
                activeTab === "healthy"
                  ? "bg-[#c6a15b] text-[#11110f]"
                  : "bg-[#c6a15b]/10 text-[#d8c08a] hover:bg-[#c6a15b]/20"
              }`}
            >
              <CheckCircle2 size={13} />
              In Stock ({stats.healthyCount})
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("archived")}
              className={`px-3 py-1.5 text-xs font-semibold uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-1.5 ${
                activeTab === "archived"
                  ? "bg-[#7a6b48] text-[#f4efe6] border border-[#c6a15b]/50"
                  : "bg-white/5 text-[#a6a095] border border-white/10 hover:border-[#c6a15b]/40 hover:text-[#d8c08a]"
              }`}
            >
              <Archive size={13} />
              Archived ({stats.archivedCount})
            </button>
          </div>

          {/* Search Box */}
          <div className="relative w-full md:w-72">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8e8a82]"
            />
            <input
              type="text"
              placeholder="Search perfume or size..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#11110f] border border-white/15 text-xs text-[#f4efe6] placeholder-[#8e8a82] focus:border-[#c6a15b] focus:outline-none"
            />
          </div>
        </div>

        {/* Matrix Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#141412] text-[#8e8a82] uppercase tracking-wider text-[11px] border-b border-white/10">
              <tr>
                <th className="py-3.5 px-4 font-medium">Fragrance</th>
                <th className="py-3.5 px-4 font-medium">Size</th>
                <th className="py-3.5 px-4 font-medium">Price</th>
                <th className="py-3.5 px-4 font-medium">Status & Health</th>
                <th className="py-3.5 px-4 font-medium text-center">Bottles Left (Direct Edit)</th>
                <th className="py-3.5 px-4 font-medium text-right">Quick Restock / Storefront</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {loading ? (
                <tr>
                  <td colSpan="6" className="py-12 text-center text-[#8e8a82]">
                    <RefreshCw size={20} className="animate-spin mx-auto mb-2 text-[#c6a15b]" />
                    Loading inventory data from cloud...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-12 text-center text-[#8e8a82]">
                    No inventory variants found matching your search or filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const isSoldOut = row.stock <= 0;
                  const isLow = row.stock > 0 && row.stock <= 5;
                  const isUpdating = updatingId === row.variantId;

                  return (
                    <tr
                      key={row.variantId}
                      className={`hover:bg-white/[0.02] transition-colors ${
                        isSoldOut ? "bg-[#b8845a]/[0.08]" : isLow ? "bg-amber-950/[0.08]" : ""
                      }`}
                    >
                      {/* Fragrance Info */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-10 shrink-0 bg-[#11110f] border border-white/10 rounded-xl flex items-center justify-center overflow-hidden">
                            {row.imageUrl ? (
                              <img
                                src={row.imageUrl}
                                alt={row.productName}
                                className="h-full w-full object-contain p-1"
                              />
                            ) : (
                              <Package size={16} className="text-[#8e8a82]" />
                            )}
                          </div>
                          <div>
                            <p className="font-semibold text-[#f4efe6] hover:text-[#c6a15b] transition">
                              {row.productName}
                            </p>
                            <p className="text-[11px] text-[#8e8a82]">
                              {row.category} · {row.gender}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Variant Size & Type */}
                      <td className="py-3.5 px-4">
                        <span className="font-mono font-medium text-[#f4efe6] bg-white/5 px-2 py-1 rounded-lg whitespace-nowrap">
                          {formatVariantLabel(row.sizeMl, row.variantType)}
                        </span>
                      </td>

                      {/* Retail Price */}
                      <td className="py-3.5 px-4 font-medium text-[#c6a15b]">
                        ₹{row.price}
                      </td>

                      {/* Stock Health Badge */}
                      <td className="py-3.5 px-4">
                        {row.isArchived ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider bg-white/5 text-[#a6a095] border border-white/20 rounded-full">
                            <Archive size={10} />
                            Archived
                          </span>
                        ) : isSoldOut ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider bg-red-950/70 text-red-300 border border-red-500/40 rounded-full">
                            <span className="h-1.5 w-1.5 rounded-full bg-red-400" />
                            SOLD OUT
                          </span>
                        ) : isLow ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider bg-amber-950/80 text-amber-300 border border-amber-500/40 rounded-full animate-pulse">
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                            Only {row.stock} left
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider bg-[#c6a15b]/10 text-[#d8c08a] border border-[#c6a15b]/35 rounded-full">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#c6a15b]" />
                            In Stock
                          </span>
                        )}
                      </td>

                      {/* Direct Editable Stepper with Safe Live Sync */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-center gap-1.5">
                          <div className="flex h-9 items-center border border-white/20 bg-[#11110f] rounded-xl overflow-hidden">
                            <button
                              type="button"
                              title="Deduct 1 bottle (requires confirmation)"
                              disabled={isUpdating || row.stock <= 0}
                              onClick={() => requestStockChange(row, -1)}
                              className="w-8 h-full flex items-center justify-center text-[#c5c1b9] hover:text-amber-400 transition cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                            >
                              <Minus size={13} />
                            </button>
                            <input
                              type="number"
                              min="0"
                              value={draftStock[row.variantId] !== undefined ? draftStock[row.variantId] : row.stock}
                              disabled={isUpdating}
                              onChange={(e) =>
                                setDraftStock((prev) => ({
                                  ...prev,
                                  [row.variantId]: e.target.value,
                                }))
                              }
                              onBlur={(e) => {
                                const val = parseInt(e.target.value, 10);
                                if (!isNaN(val) && val !== row.stock) {
                                  requestStockChange(row, val - row.stock);
                                }
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  const val = parseInt(e.currentTarget.value, 10);
                                  if (!isNaN(val) && val !== row.stock) {
                                    requestStockChange(row, val - row.stock);
                                  }
                                }
                              }}
                              className="w-14 text-center bg-transparent text-xs font-semibold text-[#f4efe6] focus:outline-none focus:ring-1 focus:ring-[#c6a15b]"
                            />
                            <button
                              type="button"
                              title="Add 1 bottle (requires confirmation)"
                              disabled={isUpdating}
                              onClick={() => requestStockChange(row, 1)}
                              className="w-8 h-full flex items-center justify-center text-[#c5c1b9] hover:text-[#c6a15b] transition cursor-pointer disabled:opacity-30"
                            >
                              <Plus size={13} />
                            </button>
                          </div>
                          {isUpdating && (
                            <RefreshCw size={12} className="animate-spin text-[#c6a15b]" />
                          )}
                        </div>
                      </td>

                      {/* Quick Restock (+5 / +10 with Confirmation Modal) & Storefront Link */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            title="Add 5 to stock (requires confirmation)"
                            disabled={isUpdating}
                            onClick={() => requestStockChange(row, 5)}
                            className="px-2.5 py-1 bg-white/5 hover:bg-[#c6a15b]/20 hover:text-[#d8c08a] border border-white/10 hover:border-[#c6a15b]/40 rounded-xl text-[11px] font-mono font-semibold transition cursor-pointer"
                          >
                            +5
                          </button>
                          <button
                            type="button"
                            title="Add 10 to stock (requires confirmation)"
                            disabled={isUpdating}
                            onClick={() => requestStockChange(row, 10)}
                            className="px-2.5 py-1 bg-white/5 hover:bg-[#c6a15b]/20 hover:text-[#d8c08a] border border-white/10 hover:border-[#c6a15b]/40 rounded-xl text-[11px] font-mono font-semibold transition cursor-pointer"
                          >
                            +10
                          </button>
                          {row.isArchived ? (
                            <button
                              type="button"
                              title="Unarchive perfume and restore it to the storefront"
                              disabled={modalLoading}
                              onClick={() => requestArchiveToggle(row, false)}
                              className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#c6a15b]/15 hover:bg-[#c6a15b] text-[#e6d5b2] hover:text-[#11110f] border border-[#c6a15b]/50 rounded-xl text-[11px] font-semibold uppercase tracking-wider transition cursor-pointer disabled:opacity-40"
                            >
                              <ArchiveRestore size={12} />
                              <span>Unarchive</span>
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                title={isSoldOut ? "Already Out of Stock" : "Mark this variant Out of Stock (sets stock to 0)"}
                                disabled={isUpdating || isSoldOut}
                                onClick={() => requestOutOfStock(row)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-red-950/60 hover:bg-red-900/70 text-red-300 border border-red-500/40 hover:border-red-400/70 rounded-xl text-[11px] font-semibold transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                              >
                                <PackageX size={12} />
                                <span>Out of Stock</span>
                              </button>
                              <button
                                type="button"
                                title="Archive entire perfume (hides all sizes from storefront)"
                                disabled={modalLoading || isUpdating}
                                onClick={() => requestArchiveToggle(row, true)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#1f1d18] hover:bg-[#2a261d] text-[#c6b287] border border-[#9b824b]/35 hover:border-[#c6a15b]/60 rounded-xl text-[11px] font-semibold transition cursor-pointer disabled:opacity-40"
                              >
                                <Archive size={12} />
                                <span>Archive</span>
                              </button>
                              <Link
                                to={`/product/${row.productId}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="View on Storefront"
                                className="p-1.5 text-[#8e8a82] hover:text-[#c6a15b] transition cursor-pointer"
                              >
                                <ExternalLink size={14} />
                              </Link>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirmation Modal for Stock Changes (+, -, +5, +10, Bulk All) */}
      {confirmModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-md border border-[#c6a15b]/40 bg-[#151512] shadow-2xl rounded-2xl p-6 relative">
            <div className="flex items-start gap-4">
              <div className={`p-3 rounded-full shrink-0 border ${
                confirmModal.isOutOfStock
                  ? "bg-red-950/60 text-red-300 border-red-500/40"
                  : "bg-[#c6a15b]/10 text-[#c6a15b] border-[#c6a15b]/30"
              }`}>
                {confirmModal.isOutOfStock ? <PackageX size={24} /> : <Boxes size={24} />}
              </div>
              <div className="flex-1">
                <h3 className="text-base font-semibold text-[#f4efe6]">
                  {confirmModal.title}
                </h3>
                <p className="text-xs text-[#c5c1b9] mt-1">
                  {confirmModal.message || "Please confirm updating stock quantity for this product in the database."}
                </p>
              </div>
            </div>

            {!confirmModal.isBulkAll && !confirmModal.isArchiveAction && (
              <div className="mt-4 p-3.5 border border-white/10 bg-[#11110f] rounded-xl space-y-2 text-xs">
                <div className="flex justify-between text-[#8e8a82]">
                  <span>Perfume:</span>
                  <span className="font-semibold text-[#f4efe6] text-right truncate max-w-[200px]">
                    {confirmModal.productName}
                  </span>
                </div>
                <div className="flex justify-between text-[#8e8a82]">
                  <span>Decant Size:</span>
                  <span className="font-medium text-[#c6a15b]">
                    {confirmModal.sizeMl}ml
                  </span>
                </div>
                <div className="h-px bg-white/10 my-1" />
                <div className="flex justify-between text-[#8e8a82]">
                  <span>Current Stock:</span>
                  <span className="font-medium text-[#f4efe6]">
                    {confirmModal.currentStock} bottles
                  </span>
                </div>
                <div className="flex justify-between text-[#8e8a82]">
                  <span>{confirmModal.addedStock > 0 ? "Adding:" : "Deducting:"}</span>
                  <span className={confirmModal.addedStock > 0 ? "font-semibold text-[#d8c08a]" : "font-semibold text-amber-400"}>
                    {confirmModal.addedStock > 0 ? `+${confirmModal.addedStock}` : confirmModal.addedStock} bottles
                  </span>
                </div>
                <div className="flex justify-between text-[#8e8a82] pt-1 border-t border-white/10">
                  <span className="font-medium text-[#f4efe6]">New Stock in Database:</span>
                  <span className="font-bold text-base text-[#c6a15b]">
                    {confirmModal.targetStock} bottles
                  </span>
                </div>
              </div>
            )}

            {confirmModal.isBulkAll && (
              <div className="mt-4 p-3.5 border border-amber-500/20 bg-amber-950/20 rounded-xl text-xs text-amber-200/90 space-y-1.5">
                <p className="font-semibold text-amber-300">Catalog-Wide Synchronization</p>
                <p>
                  This will safely set the stock of <strong>all 323 bottle variants</strong> across all 99 perfumes to <strong>10 units</strong> directly in the database.
                </p>
                <p className="text-[#8e8a82] text-[11px]">
                  You can fine-tune or reduce individual quantities later at any time from this dashboard.
                </p>
              </div>
            )}

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={modalLoading}
                onClick={() => setConfirmModal({ isOpen: false })}
                className="px-4 py-2 border border-white/15 hover:bg-white/5 text-xs text-[#c5c1b9] rounded-xl font-medium transition cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={modalLoading}
                onClick={handleConfirmRestock}
                className={`flex items-center gap-2 px-5 py-2 text-xs font-semibold rounded-xl transition cursor-pointer disabled:opacity-50 shadow-md ${
                  confirmModal.isOutOfStock
                    ? "bg-red-700 hover:bg-red-600 text-white border border-red-400/40"
                    : "bg-[#c6a15b] hover:bg-[#d8c08a] text-[#11110f]"
                }`}
              >
                {modalLoading ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" />
                    <span>Updating Database...</span>
                  </>
                ) : confirmModal.isOutOfStock ? (
                  <>
                    <PackageX size={14} />
                    <span>Confirm Out of Stock</span>
                  </>
                ) : confirmModal.isArchiveAction ? (
                  <>
                    {confirmModal.targetArchived ? <Archive size={14} /> : <ArchiveRestore size={14} />}
                    <span>{confirmModal.targetArchived ? "Confirm Archive" : "Confirm Unarchive"}</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={14} />
                    <span>OK / Confirm</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Bottom-Right Toast for Instant Feedback */}
      {feedback && (
        <div className="fixed bottom-6 right-6 z-50 max-w-sm animate-in slide-in-from-bottom-5 duration-300">
          <div
            className={`p-4 border rounded-2xl shadow-2xl flex items-start gap-3 ${
              feedback.type === "success"
                ? "bg-[#171715] border-[#c6a15b]/50 text-[#d8c08a]"
                : "bg-[#1a1612] border-[#b8845a]/50 text-[#eadbc8]"
            }`}
          >
            {feedback.type === "success" ? (
              <CheckCircle2 size={18} className="text-[#c6a15b] shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle size={18} className="text-[#d49a6a] shrink-0 mt-0.5" />
            )}
            <div className="flex-1 text-xs leading-relaxed">
              <p className="font-semibold text-[#f4efe6]">
                {feedback.type === "success" ? "Database Synchronized" : "Inventory Alert"}
              </p>
              <p className="mt-0.5 text-[#c5c1b9]">{feedback.message}</p>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-[#8e8a82] hover:text-[#f4efe6] cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
