import { useEffect, useMemo, useState } from "react";
import {
  FlaskConical,
  Plus,
  Pencil,
  Trash2,
  Power,
  Upload,
  X,
  AlertTriangle,
  CheckCircle2,
  PackageCheck,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import {
  fetchAdminPartialBottles,
  createAdminPartialBottle,
  updateAdminPartialBottle,
  deleteAdminPartialBottle,
  fetchAdminProducts,
} from "../../services/adminApi";

const INITIAL_FORM = {
  productId: "",
  name: "",
  brand: "",
  category: "",
  remainingMl: "65",
  totalMl: "100",
  price: "",
  originalPrice: "",
  stock: "1",
  boxIncluded: true,
  description: "",
  imageUrl: "",
  isActive: true,
};

export default function AdminPartialBottles() {
  const { token } = useAuth();
  const [items, setItems] = useState([]);
  const [catalogProducts, setCatalogProducts] = useState([]);
  const [loading, setLoading] = useState(Boolean(token));
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    Promise.all([
      fetchAdminPartialBottles(token),
      fetchAdminProducts(token).catch(() => []),
    ])
      .then(([partialData, productsData]) => {
        if (!active) return;
        setItems(Array.isArray(partialData) ? partialData : []);
        setCatalogProducts(Array.isArray(productsData) ? productsData : []);
      })
      .catch((err) => {
        if (active) setError(err.message || "Failed to load partial bottles.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const sortedCatalog = useMemo(() => {
    return [...catalogProducts]
      .filter((p) => !p.is_archived)
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
  }, [catalogProducts]);

  const totalUnitsPresent = useMemo(
    () => items.reduce((sum, item) => sum + Math.max(0, Number(item.stock) || 0), 0),
    [items]
  );

  const resetForm = () => {
    setForm(INITIAL_FORM);
    setEditingId(null);
  };

  const handleSelectPerfume = (productIdStr) => {
    const picked = sortedCatalog.find((p) => String(p.id) === String(productIdStr));
    if (!picked) {
      setForm((prev) => ({
        ...prev,
        productId: "",
        name: "",
        brand: "",
        category: "",
        originalPrice: "",
        description: "",
        imageUrl: "",
      }));
      return;
    }

    setForm((prev) => ({
      ...prev,
      productId: String(picked.id),
      name: picked.name || "",
      brand: picked.brand || "",
      category: picked.category || "",
      originalPrice:
        picked.full_bottle_price && Number(picked.full_bottle_price) > 0
          ? String(picked.full_bottle_price)
          : "",
      description: picked.description || "",
      imageUrl: picked.image_url || "",
    }));
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setError("Please select an image smaller than 8 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setForm((prev) => ({ ...prev, imageUrl: reader.result }));
        setError("");
      }
    };
    reader.readAsDataURL(file);
  };

  const handleEdit = (item) => {
    setError("");
    setNotice("");
    setEditingId(item.id);
    setForm({
      productId: item.productId ? String(item.productId) : "",
      name: item.name || "",
      brand: item.brand || "",
      category: item.category || "",
      remainingMl: String(item.remainingMl ?? 65),
      totalMl: String(item.totalMl ?? 100),
      price: String(item.price ?? ""),
      originalPrice: item.originalPrice != null ? String(item.originalPrice) : "",
      stock: String(item.stock ?? 1),
      boxIncluded: Boolean(item.boxIncluded),
      description: item.description || "",
      imageUrl: item.imageUrl || item.image_url || "",
      isActive: Boolean(item.isActive),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");

    if (!form.name.trim()) {
      setError("Please select a perfume from the dropdown list.");
      return;
    }

    if (!form.imageUrl.trim()) {
      setError("Please upload a photo or pick a perfume with a catalog image.");
      return;
    }

    const payload = {
      productId: form.productId ? Number(form.productId) : null,
      name: form.name.trim(),
      brand: form.brand.trim(),
      category: form.category.trim(),
      remainingMl: Number(form.remainingMl),
      totalMl: Number(form.totalMl),
      price: Number(form.price),
      originalPrice: form.originalPrice === "" ? null : Number(form.originalPrice),
      stock: Math.max(0, Math.floor(Number(form.stock || 0))),
      boxIncluded: Boolean(form.boxIncluded),
      description: form.description.trim(),
      imageUrl: form.imageUrl.trim(),
      isActive: Boolean(form.isActive),
    };

    setSaving(true);
    try {
      if (editingId) {
        const res = await updateAdminPartialBottle(token, editingId, payload);
        setItems((prev) =>
          prev.map((item) => (item.id === editingId ? res.item : item))
        );
        setNotice(res.message || `Updated "${payload.name}".`);
      } else {
        const res = await createAdminPartialBottle(token, payload);
        setItems((prev) => [res.item, ...prev]);
        setNotice(res.message || `Added "${payload.name}".`);
      }
      resetForm();
    } catch (err) {
      setError(err.message || "Unable to save partial bottle.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (item) => {
    setError("");
    setNotice("");
    try {
      const res = await updateAdminPartialBottle(token, item.id, {
        isActive: !item.isActive,
      });
      setItems((prev) => prev.map((it) => (it.id === item.id ? res.item : it)));
      setNotice(
        `"${item.name}" is now ${res.item.isActive ? "visible on the website" : "hidden"}.`
      );
    } catch (err) {
      setError(err.message || "Unable to update visibility.");
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Delete partial bottle "${item.name}"?`)) return;
    setError("");
    setNotice("");
    try {
      await deleteAdminPartialBottle(token, item.id);
      setItems((prev) => prev.filter((it) => it.id !== item.id));
      if (editingId === item.id) resetForm();
      setNotice(`Deleted "${item.name}".`);
    } catch (err) {
      setError(err.message || "Failed to delete partial bottle.");
    }
  };

  return (
    <div className="space-y-8 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#c6a15b]">
            Leftover Bottles Inventory
          </p>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl text-[#f4efe6]">
            Partial Bottles
          </h1>
          <p className="mt-2 text-xs sm:text-sm text-[#8e8a82]">
            Select a perfume from the dropdown, enter remaining ml, price, and count present. Full description and scent notes load automatically on the website.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-center">
          <div className="rounded-2xl border border-[#c6a15b]/30 bg-[#171715] px-4 py-2.5 text-center">
            <span className="block text-[10px] uppercase tracking-wider text-[#8e8a82]">
              Listings
            </span>
            <span className="font-display text-xl text-[#f4efe6] tabular-nums">
              {items.length}
            </span>
          </div>
          <div className="rounded-2xl border border-[#c6a15b]/30 bg-[#171715] px-4 py-2.5 text-center">
            <span className="block text-[10px] uppercase tracking-wider text-[#8e8a82]">
              Bottles Present
            </span>
            <span className="font-display text-xl text-[#c6a15b] tabular-nums">
              {totalUnitsPresent}
            </span>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200 flex items-center gap-2.5">
          <AlertTriangle size={16} className="shrink-0 text-rose-300" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="rounded-2xl border border-[#c6a15b]/45 bg-[#c6a15b]/10 p-4 text-xs text-[#d8c08a] flex items-center gap-2.5">
          <CheckCircle2 size={16} className="shrink-0 text-[#c6a15b]" />
          <span>{notice}</span>
        </div>
      )}

      {/* Minimal Add / Edit Partial Bottle Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-3xl border border-[#c6a15b]/35 bg-[#171715] p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FlaskConical size={18} className="text-[#c6a15b]" />
            <h2 className="font-display text-xl text-[#f4efe6]">
              {editingId ? `Edit: ${form.name || "Partial Bottle"}` : "Add Partial Bottle"}
            </h2>
          </div>

          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 rounded-xl border border-white/15 px-3 py-1.5 text-xs text-[#c5c1b9] hover:text-[#f4efe6] cursor-pointer"
            >
              <X size={13} />
              <span>Cancel Edit</span>
            </button>
          )}
        </div>

        {/* Perfume Dropdown */}
        <label className="block space-y-1.5 text-xs">
          <span className="uppercase tracking-wider text-[10px] text-[#c6a15b] block">
            Select Perfume ({sortedCatalog.length} in catalog) *
          </span>
          <select
            value={form.productId || ""}
            onChange={(e) => handleSelectPerfume(e.target.value)}
            required={!editingId || Boolean(form.productId)}
            aria-label="Select perfume from catalog"
            className="w-full rounded-xl border border-white/15 bg-[#11110f] px-3.5 py-3 text-sm text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none"
          >
            <option value="">-- Choose a perfume --</option>
            {sortedCatalog.map((p) => (
              <option key={p.id} value={String(p.id)}>
                {p.name}
                {p.brand ? ` — ${p.brand}` : ""}
              </option>
            ))}
          </select>
        </label>

        {/* Essential Quantity, Price & Count Fields */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <label className="block space-y-1.5 text-xs">
            <span className="uppercase tracking-wider text-[10px] text-[#8e8a82] block">
              Remaining (ml) *
            </span>
            <input
              type="number"
              step="0.5"
              min="1"
              required
              value={form.remainingMl}
              onChange={(e) => setForm((p) => ({ ...p, remainingMl: e.target.value }))}
              placeholder="e.g. 65"
              className="font-sans w-full rounded-xl border border-white/15 bg-[#11110f] px-3.5 py-2.5 text-sm text-[#f4efe6] tabular-nums focus:border-[#c6a15b] focus:outline-none"
            />
          </label>

          <label className="block space-y-1.5 text-xs">
            <span className="uppercase tracking-wider text-[10px] text-[#8e8a82] block">
              Bottle Size (ml) *
            </span>
            <input
              type="number"
              step="1"
              min="1"
              required
              value={form.totalMl}
              onChange={(e) => setForm((p) => ({ ...p, totalMl: e.target.value }))}
              placeholder="e.g. 100"
              className="font-sans w-full rounded-xl border border-white/15 bg-[#11110f] px-3.5 py-2.5 text-sm text-[#f4efe6] tabular-nums focus:border-[#c6a15b] focus:outline-none"
            />
          </label>

          <label className="block space-y-1.5 text-xs">
            <span className="uppercase tracking-wider text-[10px] text-[#8e8a82] block">
              Selling Price (₹) *
            </span>
            <input
              type="number"
              min="1"
              required
              value={form.price}
              onChange={(e) => setForm((p) => ({ ...p, price: e.target.value }))}
              placeholder="e.g. 4999"
              className="font-sans w-full rounded-xl border border-white/15 bg-[#11110f] px-3.5 py-2.5 text-sm text-[#f4efe6] tabular-nums focus:border-[#c6a15b] focus:outline-none"
            />
          </label>

          <label className="block space-y-1.5 text-xs">
            <span className="uppercase tracking-wider text-[10px] text-[#8e8a82] block">
              Count Present *
            </span>
            <input
              type="number"
              min="0"
              required
              value={form.stock}
              onChange={(e) => setForm((p) => ({ ...p, stock: e.target.value }))}
              className="font-sans w-full rounded-xl border border-white/15 bg-[#11110f] px-3.5 py-2.5 text-sm text-[#f4efe6] tabular-nums focus:border-[#c6a15b] focus:outline-none"
            />
          </label>
        </div>

        {/* Photo Preview + Optional Custom Upload */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#11110f] p-4">
          <div className="flex items-center gap-3">
            <div className="h-16 w-16 shrink-0 rounded-xl border border-white/10 bg-[#171715] flex items-center justify-center overflow-hidden p-1.5">
              {form.imageUrl ? (
                <img
                  src={form.imageUrl}
                  alt={form.name || "Bottle preview"}
                  className="h-full w-full object-contain"
                />
              ) : (
                <FlaskConical size={20} className="text-[#c6a15b]/45" />
              )}
            </div>
            <div>
              <p className="text-xs font-medium text-[#f4efe6]">
                {form.name ? form.name : "No perfume selected"}
              </p>
              <p className="text-[11px] text-[#8e8a82]">
                {form.imageUrl
                  ? "Uses catalog photo by default, or upload an actual bottle photo."
                  : "Pick a perfume above or upload a bottle photo."}
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-1.5 rounded-xl border border-[#c6a15b]/45 bg-[#c6a15b]/10 px-3.5 py-2 text-xs font-semibold text-[#d8c08a] hover:bg-[#c6a15b] hover:text-[#11110f] transition cursor-pointer">
            <Upload size={14} />
            <span>Upload Bottle Photo</span>
            <input
              type="file"
              accept="image/*"
              onChange={handleFileUpload}
              className="sr-only"
            />
          </label>
        </div>

        {/* Options & Submit */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <div className="flex flex-wrap items-center gap-5">
            <label className="inline-flex items-center gap-2 text-xs text-[#d8c08a] cursor-pointer">
              <input
                type="checkbox"
                checked={form.boxIncluded}
                onChange={(e) =>
                  setForm((p) => ({ ...p, boxIncluded: e.target.checked }))
                }
                className="accent-[#c6a15b] cursor-pointer"
              />
              <span>Original Box Included</span>
            </label>

            <label className="inline-flex items-center gap-2 text-xs text-[#f4efe6] cursor-pointer">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) =>
                  setForm((p) => ({ ...p, isActive: e.target.checked }))
                }
                className="accent-[#c6a15b] cursor-pointer"
              />
              <span>Show on Website</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-2xl bg-[#c6a15b] hover:bg-[#d8c08a] text-[#11110f] px-6 py-2.5 text-xs font-semibold uppercase tracking-widest transition disabled:opacity-60 cursor-pointer"
          >
            <Plus size={15} />
            <span>
              {saving
                ? "Saving..."
                : editingId
                ? "Update Partial Bottle"
                : "Add Partial Bottle"}
            </span>
          </button>
        </div>
      </form>

      {/* Saved Partial Bottles List */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8e8a82]">
            Partial Bottles List ({items.length} · {totalUnitsPresent} bottles present)
          </p>
        </div>

        {loading ? (
          <div className="h-24 rounded-2xl border border-white/10 bg-[#171715] animate-pulse" />
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#171715] p-8 text-center text-xs text-[#8e8a82]">
            No partial bottles added yet. Select a perfume above to add one.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {items.map((item) => {
              const pct = Math.min(
                100,
                Math.max(1, Math.round((item.remainingMl / item.totalMl) * 100))
              );
              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-white/10 bg-[#171715] p-4 flex gap-4"
                >
                  <div className="h-24 w-24 shrink-0 rounded-xl border border-white/10 bg-[#11110f] flex items-center justify-center p-2 overflow-hidden">
                    <img
                      src={item.imageUrl || item.image_url}
                      alt={item.name}
                      className="h-full w-full object-contain"
                    />
                  </div>

                  <div className="min-w-0 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#c6a15b]">
                          {item.brand || item.category || "Partial"}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${
                            !item.isActive
                              ? "border border-white/15 bg-white/5 text-[#8e8a82]"
                              : item.stock > 0
                              ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                              : "border border-amber-500/40 bg-amber-500/15 text-amber-300"
                          }`}
                        >
                          {!item.isActive
                            ? "Hidden"
                            : item.stock > 0
                            ? `${item.stock} present`
                            : "Sold Out"}
                        </span>
                      </div>

                      <h3 className="font-display text-lg text-[#f4efe6] truncate">
                        {item.name}
                      </h3>

                      <div className="mt-1 flex items-center gap-2 text-xs font-sans tabular-nums">
                        <span className="font-semibold text-[#d8c08a]">
                          {item.remainingMl}ml / {item.totalMl}ml ({pct}%)
                        </span>
                        <span className="text-[#8e8a82]">·</span>
                        <span className="font-semibold text-[#f4efe6]">
                          ₹{item.price.toLocaleString("en-IN")}
                        </span>
                        {item.boxIncluded && (
                          <span className="inline-flex items-center gap-1 text-[10px] text-[#c6a15b]">
                            <PackageCheck size={11} /> Box
                          </span>
                        )}
                      </div>

                      <div className="mt-1.5 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#c6a15b]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-end gap-1.5 border-t border-white/10 pt-2">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(item)}
                        title={item.isActive ? "Hide from website" : "Show on website"}
                        className="rounded-lg border border-white/10 bg-[#11110f] px-2.5 py-1 text-[#c5c1b9] hover:border-[#c6a15b]/50 hover:text-[#c6a15b] transition cursor-pointer"
                      >
                        <Power size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEdit(item)}
                        title="Edit partial bottle"
                        className="rounded-lg border border-white/10 bg-[#11110f] px-2.5 py-1 text-[#c5c1b9] hover:border-[#c6a15b]/50 hover:text-[#c6a15b] transition cursor-pointer"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(item)}
                        title="Delete partial bottle"
                        className="rounded-lg border border-white/10 bg-[#11110f] px-2.5 py-1 text-[#c5c1b9] hover:border-rose-500/50 hover:text-rose-300 transition cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
