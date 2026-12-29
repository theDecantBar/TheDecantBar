import { useEffect, useState, useMemo, useRef } from "react";
import {
  Layers,
  Plus,
  Edit2,
  Trash2,
  Search,
  ArrowUp,
  ArrowDown,
  X,
  Upload,
  Loader2,
  ExternalLink,
  Check,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { fetchAdminProducts, uploadAdminProductImage } from "../../services/adminApi";
import {
  fetchAdminDiscoverySets,
  createAdminDiscoverySet,
  updateAdminDiscoverySet,
  deleteAdminDiscoverySet,
  addProductToAdminDiscoverySet,
  removeProductFromAdminDiscoverySet,
  reorderAdminDiscoverySetProducts,
  fetchDiscoverySetsStatus,
  updateAdminDiscoverySetsStatus,
} from "../../services/discoverySetApi";

const SELECTION_TYPES = [
  { value: "fixed", label: "Fixed Quantity" },
  { value: "choose_any", label: "Choose Any N" },
  { value: "all", label: "All Perfumes" },
  { value: "multiple", label: "Multiple Options (e.g. 5, 6 or All)" },
];

function slugify(input) {
  return String(input || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function parseAllowedInput(raw) {
  return String(raw || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .map((s) => (s === "all" ? "all" : Number(s)))
    .filter((v) => v === "all" || (Number.isInteger(v) && v > 0));
}

export default function AdminDiscoverySets() {
  const { token } = useAuth();
  const [sets, setSets] = useState([]);
  const [storefrontStatus, setStorefrontStatus] = useState("coming_soon");
  const [statusSaving, setStatusSaving] = useState(false);
  const [catalogProducts, setCatalogProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSet, setEditingSet] = useState(null);
  const [manageSetId, setManageSetId] = useState(null);
  const [productSearch, setProductSearch] = useState("");
  const [busy, setBusy] = useState(false);

  const managedSet = useMemo(
    () => sets.find((s) => s.id === manageSetId) || null,
    [sets, manageSetId]
  );

  const showToast = (type, message) => {
    setFeedback({ type, message });
    setTimeout(() => setFeedback(null), 4500);
  };

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [setsData, productsData, statusData] = await Promise.all([
          fetchAdminDiscoverySets(token),
          fetchAdminProducts(token),
          fetchDiscoverySetsStatus(),
        ]);
        if (!active) return;
        setSets(Array.isArray(setsData) ? setsData : []);
        setCatalogProducts(Array.isArray(productsData) ? productsData : []);
        if (statusData?.status) setStorefrontStatus(statusData.status);
      } catch (err) {
        if (active) showToast("error", err.message || "Failed to load discovery sets.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [token]);

  const handleSaveSet = async (payload) => {
    setBusy(true);
    try {
      if (editingSet) {
        const res = await updateAdminDiscoverySet(token, editingSet.id, payload);
        setSets((prev) => prev.map((s) => (s.id === editingSet.id ? res.discoverySet : s)));
        showToast("success", res.message || "Discovery set updated.");
      } else {
        const res = await createAdminDiscoverySet(token, payload);
        setSets((prev) => [...prev, res.discoverySet]);
        showToast("success", res.message || "Discovery set created.");
      }
      setModalOpen(false);
      setEditingSet(null);
    } catch (err) {
      showToast("error", err.message || "Failed to save discovery set.");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (set) => {
    try {
      const res = await updateAdminDiscoverySet(token, set.id, { is_active: !set.is_active });
      setSets((prev) => prev.map((s) => (s.id === set.id ? res.discoverySet : s)));
      showToast("success", `"${set.name}" is now ${res.discoverySet.is_active ? "active" : "inactive"}.`);
    } catch (err) {
      showToast("error", err.message || "Failed to update status.");
    }
  };

  const handleStorefrontStatusChange = async (nextStatus) => {
    if (statusSaving || nextStatus === storefrontStatus) return;
    setStatusSaving(true);
    try {
      const res = await updateAdminDiscoverySetsStatus(token, nextStatus);
      setStorefrontStatus(res.status);
      showToast("success", res.message || "Storefront status updated.");
    } catch (err) {
      showToast("error", err.message || "Failed to update storefront status.");
    } finally {
      setStatusSaving(false);
    }
  };

  const handleDeleteSet = async (set) => {
    if (!window.confirm(`Permanently delete "${set.name}"? Individual perfume records will NOT be deleted.`)) {
      return;
    }
    try {
      await deleteAdminDiscoverySet(token, set.id);
      setSets((prev) => prev.filter((s) => s.id !== set.id));
      if (manageSetId === set.id) setManageSetId(null);
      showToast("success", `"${set.name}" deleted.`);
    } catch (err) {
      showToast("error", err.message || "Failed to delete discovery set.");
    }
  };

  const handleAddProduct = async (productId) => {
    if (!managedSet) return;
    try {
      const res = await addProductToAdminDiscoverySet(token, managedSet.id, productId);
      setSets((prev) => prev.map((s) => (s.id === managedSet.id ? res.discoverySet : s)));
      showToast("success", "Perfume added to set.");
    } catch (err) {
      showToast("error", err.message || "Failed to add perfume.");
    }
  };

  const handleRemoveProduct = async (productId) => {
    if (!managedSet) return;
    try {
      const res = await removeProductFromAdminDiscoverySet(token, managedSet.id, productId);
      setSets((prev) => prev.map((s) => (s.id === managedSet.id ? res.discoverySet : s)));
      showToast("success", "Perfume removed from set.");
    } catch (err) {
      showToast("error", err.message || "Failed to remove perfume.");
    }
  };

  const handleMoveProduct = async (index, direction) => {
    if (!managedSet) return;
    const list = [...(managedSet.products || [])];
    const target = index + direction;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    const orderedIds = list.map((p) => p.id);
    try {
      const res = await reorderAdminDiscoverySetProducts(token, managedSet.id, orderedIds);
      setSets((prev) => prev.map((s) => (s.id === managedSet.id ? res.discoverySet : s)));
    } catch (err) {
      showToast("error", err.message || "Failed to reorder perfumes.");
    }
  };

  const availableProducts = useMemo(() => {
    if (!managedSet) return [];
    const existingIds = new Set((managedSet.products || []).map((p) => p.id));
    const q = productSearch.trim().toLowerCase();
    return catalogProducts
      .filter((p) => !existingIds.has(p.id))
      .filter((p) => !q || `${p.name || ""} ${p.brand || ""}`.toLowerCase().includes(q))
      .slice(0, 20);
  }, [catalogProducts, managedSet, productSearch]);

  return (
    <div className="space-y-8 max-w-7xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          
          <h1 className="font-display text-3xl text-[#f4efe6] mt-1">
            Discovery Sets
          </h1>
          <p className="text-xs text-[#8e8a82] mt-1">
            Create themed discovery sets, assign perfumes from the existing catalog, and configure selection rules & pricing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start">
          {/* Global Storefront Mode Toggle */}
          <div
            role="group"
            aria-label="Discovery Sets storefront mode"
            className="inline-flex items-center rounded-xl border border-white/10 bg-[#171715] p-1"
          >
            <button
              type="button"
              disabled={statusSaving}
              onClick={() => handleStorefrontStatusChange("coming_soon")}
              className={`rounded-lg px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider transition cursor-pointer disabled:opacity-60 ${
                storefrontStatus === "coming_soon"
                  ? "bg-[#c6a15b]/20 text-[#e6d19a] border border-[#c6a15b]/45"
                  : "text-[#8e8a82] hover:text-[#f4efe6] border border-transparent"
              }`}
            >
              Coming Soon
            </button>
            <button
              type="button"
              disabled={statusSaving}
              onClick={() => handleStorefrontStatusChange("active")}
              className={`rounded-lg px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider transition cursor-pointer disabled:opacity-60 ${
                storefrontStatus === "active"
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40"
                  : "text-[#8e8a82] hover:text-[#f4efe6] border border-transparent"
              }`}
            >
              Active
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingSet(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-[#c6a15b] bg-[#c6a15b] px-5 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#11110f] hover:bg-[#d8c08a] transition cursor-pointer"
          >
            <Plus size={15} />
            New Discovery Set
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.type === "error"
              ? "border-red-500/40 bg-red-500/10 text-red-200"
              : "border-[#c6a15b]/40 bg-[#c6a15b]/10 text-[#d8c08a]"
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* Sets Table / Cards */}
      {loading ? (
        <div className="py-16 text-center text-xs text-[#8e8a82]">
          <Loader2 size={20} className="mx-auto mb-2 animate-spin text-[#c6a15b]" />
          Loading discovery sets...
        </div>
      ) : sets.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#171715] p-10 text-center">
          <Layers size={28} className="mx-auto mb-3 text-[#c6a15b]/60" />
          <p className="text-sm text-[#f4efe6]">No discovery sets yet.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {sets.map((set) => {
            const allowed = Array.isArray(set.allowed_quantities) ? set.allowed_quantities : [];
            return (
              <div
                key={set.id}
                className="flex flex-col rounded-2xl border border-white/10 bg-[#171715] overflow-hidden"
              >
                <div className="flex items-start gap-4 p-4 border-b border-white/5">
                  <div className="h-16 w-14 shrink-0 rounded-xl border border-white/10 bg-[#11110f] flex items-center justify-center overflow-hidden">
                    {set.cover_image || set.products?.[0]?.image_url ? (
                      <img
                        src={set.cover_image || set.products[0].image_url}
                        alt={set.name}
                        className="h-full w-full object-contain p-1"
                      />
                    ) : (
                      <Layers size={20} className="text-[#c6a15b]/50" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-lg text-[#f4efe6] truncate">
                        {set.name}
                      </h2>
                      <button
                        type="button"
                        onClick={() => handleToggleActive(set)}
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider border cursor-pointer transition ${
                          set.is_active
                            ? "border-[#c6a15b]/40 bg-[#c6a15b]/15 text-[#d8c08a]"
                            : "border-white/15 bg-white/5 text-[#8e8a82]"
                        }`}
                      >
                        {set.is_active ? "Active" : "Inactive"}
                      </button>
                    </div>
                    <p className="text-[11px] font-mono text-[#8e8a82] truncate">
                      /discovery-sets/{set.slug}
                    </p>
                    <p className="mt-1.5 text-[11px] text-[#c5c1b9]">
                      {set.products?.length || 0} perfume(s) ·{" "}
                      {allowed.length > 0 ? allowed.join(", ") : "Rules not set"}
                    </p>
                  </div>
                </div>

                {/* Sizes & Pricing preview */}
                <div className="px-4 py-3 text-[11px] text-[#8e8a82] flex flex-wrap gap-1.5">
                  {Array.isArray(set.sizes) && set.sizes.length > 0 ? (
                    set.sizes.map((s) => (
                      <span
                        key={s.id}
                        className={`rounded-lg border px-2 py-0.5 text-[10px] ${
                          s.is_active
                            ? "border-[#c6a15b]/30 bg-[#c6a15b]/10 text-[#d8c08a]"
                            : "border-white/10 bg-[#11110f] text-[#8e8a82] line-through"
                        }`}
                      >
                        {s.label || `${s.volume_ml}ml`}
                      </span>
                    ))
                  ) : (
                    <span className="italic">No sizes set yet</span>
                  )}
                  {set.starting_price && (
                    <span className="ml-auto font-semibold text-[#c6a15b]">
                      From ₹{Number(set.starting_price).toLocaleString("en-IN")}
                    </span>
                  )}
                </div>

                {/* Actions */}
                <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-white/10 bg-[#141412] px-4 py-3">
                  <button
                    type="button"
                    onClick={() => {
                      setManageSetId(set.id);
                      setProductSearch("");
                    }}
                    className="flex-1 rounded-xl border border-[#c6a15b]/40 bg-[#c6a15b]/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#d8c08a] hover:bg-[#c6a15b] hover:text-[#11110f] transition cursor-pointer"
                  >
                    Manage Perfumes
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSet(set);
                      setModalOpen(true);
                    }}
                    title="Edit set"
                    className="rounded-xl border border-white/10 p-1.5 text-[#c5c1b9] hover:border-[#c6a15b] hover:text-[#c6a15b] transition cursor-pointer"
                  >
                    <Edit2 size={14} />
                  </button>
                  <Link
                    to={`/discovery-sets/${set.slug}`}
                    target="_blank"
                    rel="noreferrer"
                    title="View live page"
                    className="rounded-xl border border-white/10 p-1.5 text-[#c5c1b9] hover:border-[#c6a15b] hover:text-[#c6a15b] transition"
                  >
                    <ExternalLink size={14} />
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleDeleteSet(set)}
                    title="Delete set"
                    className="rounded-xl border border-white/10 p-1.5 text-[#8e8a82] hover:border-red-500/50 hover:text-red-400 transition cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Manage Perfumes Drawer / Modal */}
      {managedSet && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden rounded-2xl border border-[#c6a15b]/35 bg-[#151512]">
            <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
              <div>
                <h2 className="font-display text-xl text-[#f4efe6]">
                  {managedSet.name} — Perfumes
                </h2>
                <p className="text-[11px] text-[#8e8a82]">
                  Add, remove, and reorder perfumes from the existing catalog.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManageSetId(null)}
                className="text-[#8e8a82] hover:text-[#f4efe6] p-1 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 overflow-y-auto p-6">
              {/* Current Set Lineup */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-[#c6a15b] mb-3">
                  In Set ({managedSet.products?.length || 0})
                </h3>
                {(managedSet.products || []).length === 0 ? (
                  <p className="text-xs text-[#8e8a82] rounded-xl border border-dashed border-white/15 p-6 text-center">
                    No perfumes added yet. Search on the right to add perfumes.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {managedSet.products.map((p, idx) => (
                      <div
                        key={p.id}
                        className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#11110f] p-2.5"
                      >
                        <span className="w-5 text-center text-[10px] font-mono text-[#8e8a82]">
                          {idx + 1}
                        </span>
                        {p.image_url ? (
                          <img
                            src={p.image_url}
                            alt={p.name}
                            className="h-10 w-8 rounded object-contain bg-[#1a1a16]"
                          />
                        ) : (
                          <div className="h-10 w-8 rounded bg-[#1a1a16]" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-[#f4efe6] truncate">
                            {p.name}
                          </p>
                          <p className="text-[10px] text-[#8e8a82] truncate">
                            {p.brand || p.category}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveProduct(idx, -1)}
                            className="p-1 text-[#8e8a82] hover:text-[#c6a15b] disabled:opacity-30 cursor-pointer"
                            title="Move up"
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            disabled={idx === managedSet.products.length - 1}
                            onClick={() => handleMoveProduct(idx, 1)}
                            className="p-1 text-[#8e8a82] hover:text-[#c6a15b] disabled:opacity-30 cursor-pointer"
                            title="Move down"
                          >
                            <ArrowDown size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveProduct(p.id)}
                            className="p-1 text-[#8e8a82] hover:text-red-400 cursor-pointer"
                            title="Remove from set"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Add Perfumes from Catalog */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-[#c6a15b] mb-3">
                  Add from Catalog
                </h3>
                <div className="relative mb-3">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8e8a82]" />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Search perfume name or brand..."
                    className="w-full rounded-xl border border-white/15 bg-[#11110f] pl-9 pr-3 py-2 text-xs text-[#f4efe6] placeholder-[#8e8a82] focus:border-[#c6a15b] focus:outline-none"
                  />
                </div>
                <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                  {availableProducts.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center gap-3 rounded-xl border border-white/5 bg-[#11110f] p-2.5"
                    >
                      {p.image_url ? (
                        <img
                          src={p.image_url}
                          alt={p.name}
                          className="h-9 w-8 rounded object-contain bg-[#1a1a16]"
                        />
                      ) : (
                        <div className="h-9 w-8 rounded bg-[#1a1a16]" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-[#f4efe6] truncate">{p.name}</p>
                        <p className="text-[10px] text-[#8e8a82] truncate">
                          {p.brand || p.category}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddProduct(p.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#c6a15b]/40 bg-[#c6a15b]/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#d8c08a] hover:bg-[#c6a15b] hover:text-[#11110f] transition cursor-pointer"
                      >
                        <Plus size={11} /> Add
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Discovery Set Modal */}
      {modalOpen && (
        <DiscoverySetFormModal
          token={token}
          initialSet={editingSet}
          busy={busy}
          onClose={() => {
            setModalOpen(false);
            setEditingSet(null);
          }}
          onSave={handleSaveSet}
        />
      )}
    </div>
  );
}

function DiscoverySetFormModal({ token, initialSet, busy, onClose, onSave }) {
  const fileRef = useRef(null);
  const [name, setName] = useState(initialSet?.name || "");
  const [slug, setSlug] = useState(initialSet?.slug || "");
  const [slugEdited, setSlugEdited] = useState(Boolean(initialSet));
  const [description, setDescription] = useState(initialSet?.description || "");
  const [coverImage, setCoverImage] = useState(initialSet?.cover_image || "");
  const [selectionType, setSelectionType] = useState(initialSet?.selection_type || "multiple");
  const [allowedRaw, setAllowedRaw] = useState(
    Array.isArray(initialSet?.allowed_quantities) ? initialSet.allowed_quantities.join(", ") : "5, 6, all"
  );
  // Per-quantity size & price rows initialized strictly from DB pricing_matrix (zero mock defaults)
  const [sizePricesByOpt, setSizePricesByOpt] = useState(() => {
    const map = {};
    const matrix = Array.isArray(initialSet?.pricing_matrix) ? initialSet.pricing_matrix : [];
    const options = Array.isArray(initialSet?.options) ? initialSet.options : [];
    const optKeyById = new Map(options.map((o) => [o.id, String(o.option_key).toLowerCase()]));
    for (const row of matrix) {
      const k = String(row.option_key || optKeyById.get(row.option_id) || "").toLowerCase();
      if (!k) continue;
      if (!map[k]) map[k] = [];
      map[k].push({ volume_ml: String(row.volume_ml), price: String(row.price) });
    }
    for (const k of Object.keys(map)) {
      map[k].sort((a, b) => Number(a.volume_ml) - Number(b.volume_ml));
    }
    return map;
  });
  const [isActive, setIsActive] = useState(initialSet?.is_active ?? true);
  const [uploading, setUploading] = useState(false);

  const parsedOptions = useMemo(() => {
    if (selectionType === "all") return ["all"];
    return parseAllowedInput(allowedRaw).map((q) => String(q).toLowerCase());
  }, [allowedRaw, selectionType]);

  const addSizeRow = (optKey) => {
    setSizePricesByOpt((prev) => ({
      ...prev,
      [optKey]: [...(prev[optKey] || []), { volume_ml: "", price: "" }],
    }));
  };

  const updateSizeRow = (optKey, rowIdx, field, value) => {
    setSizePricesByOpt((prev) => ({
      ...prev,
      [optKey]: (prev[optKey] || []).map((row, i) =>
        i === rowIdx ? { ...row, [field]: value } : row
      ),
    }));
  };

  const removeSizeRow = (optKey, rowIdx) => {
    setSizePricesByOpt((prev) => ({
      ...prev,
      [optKey]: (prev[optKey] || []).filter((_, i) => i !== rowIdx),
    }));
  };

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const res = await uploadAdminProductImage(token, reader.result, file.name);
          setCoverImage(res.imageUrl);
        } catch (err) {
          alert(err.message || "Image upload failed");
        } finally {
          setUploading(false);
        }
      };
      reader.readAsDataURL(file);
    } catch {
      setUploading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim()) {
      alert("Discovery set name is required.");
      return;
    }
    const cleanAllowed = selectionType === "all" ? ["all"] : parseAllowedInput(allowedRaw);
    const quantityPricing = [];

    for (const optKey of parsedOptions) {
      const isAll = optKey === "all";
      const label = isAll
        ? "All Perfumes"
        : selectionType === "fixed"
        ? `Fixed ${optKey}`
        : `Pick ${optKey}`;
      const rows = (sizePricesByOpt[optKey] || []).filter(
        (r) => String(r.volume_ml).trim() !== "" || String(r.price).trim() !== ""
      );

      const seenVol = new Set();
      const cleanedSizes = [];
      for (const r of rows) {
        const vol = Number(r.volume_ml);
        const pr = Number(r.price);
        if (!Number.isFinite(vol) || vol <= 0 || !Number.isFinite(pr) || pr <= 0) {
          alert(`Enter a valid positive size (ml) and price (₹) under ${label}.`);
          return;
        }
        const vk = vol.toFixed(2);
        if (seenVol.has(vk)) {
          alert(`Duplicate size ${vol}ml under ${label}. Each size can appear only once per quantity.`);
          return;
        }
        seenVol.add(vk);
        cleanedSizes.push({ volume_ml: vol, price: pr });
      }

      quantityPricing.push({
        option_key: optKey,
        label,
        is_all: isAll,
        required_count: isAll ? null : Number(optKey),
        sizes: cleanedSizes,
      });
    }

    onSave({
      name: name.trim(),
      slug: slugify(slug || name),
      description: description.trim(),
      cover_image: coverImage.trim() || null,
      selection_type: selectionType,
      allowed_quantities: cleanAllowed,
      quantity_pricing: quantityPricing,
      is_active: isActive,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#c6a15b]/35 bg-[#151512] p-6 space-y-5"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h2 className="font-display text-2xl text-[#f4efe6]">
            {initialSet ? "Edit Discovery Set" : "Create Discovery Set"}
          </h2>
          <button type="button" onClick={onClose} className="text-[#8e8a82] hover:text-[#f4efe6] p-1 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[10px] uppercase tracking-wider text-[#8e8a82] mb-1">
              Set Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (!slugEdited) setSlug(slugify(e.target.value));
              }}
              className="w-full rounded-xl border border-white/15 bg-[#11110f] px-3 py-2 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[10px] uppercase tracking-wider text-[#8e8a82] mb-1">
              URL Slug *
            </label>
            <input
              type="text"
              required
              value={slug}
              onChange={(e) => {
                setSlugEdited(true);
                setSlug(e.target.value);
              }}
              className="w-full rounded-xl border border-white/15 bg-[#11110f] px-3 py-2 text-xs font-mono text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-[10px] uppercase tracking-wider text-[#8e8a82] mb-1">
            Description
          </label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-xl border border-white/15 bg-[#11110f] px-3 py-2 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-[10px] uppercase tracking-wider text-[#8e8a82] mb-1">
            Cover Image
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={coverImage}
              onChange={(e) => setCoverImage(e.target.value)}
              placeholder="Paste image URL or upload..."
              className="flex-1 rounded-xl border border-white/15 bg-[#11110f] px-3 py-2 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none"
            />
            <input ref={fileRef} type="file" accept="image/*" onChange={handleUpload} className="hidden" />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#1b1b18] px-3 py-2 text-[11px] text-[#d8c08a] hover:border-[#c6a15b] transition cursor-pointer"
            >
              {uploading ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
              Upload
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[10px] uppercase tracking-wider text-[#8e8a82] mb-1">
              Selection Type
            </label>
            <select
              value={selectionType}
              onChange={(e) => setSelectionType(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-[#11110f] px-3 py-2 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none"
            >
              {SELECTION_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] uppercase tracking-wider text-[#8e8a82] mb-1">
              Allowed Quantities (comma-separated)
            </label>
            <input
              type="text"
              disabled={selectionType === "all"}
              value={selectionType === "all" ? "all" : allowedRaw}
              onChange={(e) => setAllowedRaw(e.target.value)}
              placeholder="e.g. 5, 6, all  or  3"
              className="w-full rounded-xl border border-white/15 bg-[#11110f] px-3 py-2 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none disabled:opacity-50"
            />
          </div>
        </div>

        {/* 6. Quantity-Wise Pricing & Size Configuration */}
        {parsedOptions.length > 0 && (
          <div className="space-y-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#c6a15b]">
                Pricing & Size Configuration
              </p>
              <p className="text-[11px] text-[#8e8a82] mt-0.5">
                Add independent decant sizes (ml) and bundle prices (₹) separately for each selection quantity.
              </p>
            </div>

            {parsedOptions.map((optKey) => {
              const rows = sizePricesByOpt[optKey] || [];
              const heading =
                optKey === "all"
                  ? initialSet?.products?.length
                    ? `ALL PERFUMES (${initialSet.products.length})`
                    : "ALL PERFUMES"
                  : selectionType === "fixed"
                  ? `FIXED ${optKey} PERFUMES`
                  : `PICK ${optKey} PERFUMES`;

              return (
                <div
                  key={optKey}
                  className="rounded-xl border border-[#c6a15b]/25 bg-[#11110f] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#f4efe6]">
                      {heading}
                    </h4>
                    <span className="text-[10px] text-[#8e8a82]">
                      {rows.length} {rows.length === 1 ? "size" : "sizes"}
                    </span>
                  </div>

                  {rows.length > 0 && (
                    <div className="space-y-2">
                      <div className="grid grid-cols-[1fr_1fr_auto] gap-2.5 text-[10px] uppercase tracking-wider text-[#8e8a82] px-1">
                        <span>Decant Size (ml)</span>
                        <span>Price (₹)</span>
                        <span className="w-7" />
                      </div>
                      {rows.map((row, rIdx) => (
                        <div key={rIdx} className="grid grid-cols-[1fr_1fr_auto] gap-2.5 items-center">
                          <input
                            type="number"
                            step="any"
                            min="0.5"
                            required
                            placeholder="e.g. 2, 5, 10, 15"
                            value={row.volume_ml}
                            onChange={(e) => updateSizeRow(optKey, rIdx, "volume_ml", e.target.value)}
                            className="w-full rounded-lg border border-white/15 bg-[#171715] px-2.5 py-1.5 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none"
                          />
                          <input
                            type="number"
                            min="1"
                            required
                            placeholder="e.g. 1500"
                            value={row.price}
                            onChange={(e) => updateSizeRow(optKey, rIdx, "price", e.target.value)}
                            className="w-full rounded-lg border border-white/15 bg-[#171715] px-2.5 py-1.5 text-xs font-semibold text-[#c6a15b] focus:border-[#c6a15b] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => removeSizeRow(optKey, rIdx)}
                            title="Remove size variant"
                            className="p-1.5 text-[#8e8a82] hover:text-red-400 transition cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => addSizeRow(optKey)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#c6a15b]/45 bg-[#c6a15b]/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-[#d8c08a] hover:bg-[#c6a15b] hover:text-[#11110f] transition cursor-pointer"
                  >
                    <Plus size={11} /> Add Size Variant
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <label className="inline-flex items-center gap-2 text-xs text-[#c5c1b9] cursor-pointer">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="accent-[#c6a15b]"
          />
          Active (visible on Discovery Sets storefront)
        </label>

        <div className="flex justify-end gap-3 border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/15 px-4 py-2 text-xs uppercase tracking-wider text-[#c5c1b9] hover:bg-white/5 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#c6a15b] bg-[#c6a15b] px-5 py-2 text-xs font-semibold uppercase tracking-wider text-[#11110f] hover:bg-[#d8c08a] disabled:opacity-50 cursor-pointer"
          >
            <Check size={14} />
            {busy ? "Saving..." : initialSet ? "Save Changes" : "Create Set"}
          </button>
        </div>
      </form>
    </div>
  );
}
