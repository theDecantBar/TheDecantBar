import { useEffect, useState } from "react";
import {
  Ticket,
  Plus,
  Copy,
  Check,
  Pencil,
  Trash2,
  Power,
  X,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";
import {
  fetchAdminPromoCodes,
  createAdminPromoCode,
  updateAdminPromoCode,
  deleteAdminPromoCode,
} from "../../services/adminApi";

const INITIAL_FORM = {
  code: "",
  description: "",
  discountType: "percent",
  discountValue: "5",
  maxDiscountAmount: "",
  minSubtotal: "0",
  usageLimit: "",
  perUserLimit: "",
  expiresAt: "",
  allowStacking: true,
  isActive: true,
};

function toDateInputValue(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

export default function PromoCodesSection({ token }) {
  const [promos, setPromos] = useState([]);
  const [loading, setLoading] = useState(Boolean(token));
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [copiedId, setCopiedId] = useState(null);
  const [nowTs, setNowTs] = useState(() => Date.now());

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    fetchAdminPromoCodes(token)
      .then((data) => {
        if (!active) return;
        setPromos(Array.isArray(data) ? data : []);
        setNowTs(Date.now());
      })
      .catch((err) => {
        if (active) setError(err.message || "Failed to load promo codes.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const resetForm = () => {
    setForm(INITIAL_FORM);
    setEditingId(null);
  };

  const handleEdit = (promo) => {
    setError("");
    setNotice("");
    setEditingId(promo.id);
    setForm({
      code: promo.code || "",
      description: promo.description || "",
      discountType: promo.discountType || "percent",
      discountValue: String(promo.discountValue ?? 5),
      maxDiscountAmount:
        promo.maxDiscountAmount != null ? String(promo.maxDiscountAmount) : "",
      minSubtotal: String(promo.minSubtotal ?? 0),
      usageLimit: promo.usageLimit != null ? String(promo.usageLimit) : "",
      perUserLimit: promo.perUserLimit != null ? String(promo.perUserLimit) : "",
      expiresAt: toDateInputValue(promo.expiresAt),
      allowStacking: Boolean(promo.allowStacking),
      isActive: Boolean(promo.isActive),
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");

    const payload = {
      code: form.code.trim().toUpperCase(),
      description: form.description.trim(),
      discountType: form.discountType,
      discountValue: Number(form.discountValue),
      maxDiscountAmount:
        form.discountType === "percent" && form.maxDiscountAmount !== ""
          ? Number(form.maxDiscountAmount)
          : null,
      minSubtotal: form.minSubtotal === "" ? 0 : Number(form.minSubtotal),
      usageLimit: form.usageLimit === "" ? null : Number(form.usageLimit),
      perUserLimit: form.perUserLimit === "" ? null : Number(form.perUserLimit),
      expiresAt: form.expiresAt ? `${form.expiresAt}T23:59:59.000Z` : null,
      allowStacking: Boolean(form.allowStacking),
      isActive: Boolean(form.isActive),
    };

    if (!payload.code) {
      setError("Please enter a promo code (e.g. VIP5).");
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        const res = await updateAdminPromoCode(token, editingId, payload);
        setPromos((prev) =>
          prev.map((p) => (p.id === editingId ? res.promo : p))
        );
        setNotice(res.message || `Promo code "${payload.code}" updated.`);
      } else {
        const res = await createAdminPromoCode(token, payload);
        setPromos((prev) => [res.promo, ...prev]);
        setNotice(res.message || `Promo code "${payload.code}" created.`);
      }
      resetForm();
    } catch (err) {
      setError(err.message || "Unable to save promo code.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (promo) => {
    setError("");
    setNotice("");
    try {
      const res = await updateAdminPromoCode(token, promo.id, {
        isActive: !promo.isActive,
      });
      setPromos((prev) =>
        prev.map((p) => (p.id === promo.id ? res.promo : p))
      );
      setNotice(
        `Promo code "${promo.code}" is now ${res.promo.isActive ? "active" : "paused"}.`
      );
    } catch (err) {
      setError(err.message || "Unable to update promo code status.");
    }
  };

  const handleDelete = async (promo) => {
    if (!window.confirm(`Delete promo code "${promo.code}"?`)) return;
    setError("");
    setNotice("");
    try {
      await deleteAdminPromoCode(token, promo.id);
      setPromos((prev) => prev.filter((p) => p.id !== promo.id));
      if (editingId === promo.id) resetForm();
      setNotice(`Promo code "${promo.code}" deleted.`);
    } catch (err) {
      setError(err.message || "Failed to delete promo code.");
    }
  };

  const handleCopy = async (promo) => {
    try {
      await navigator.clipboard.writeText(promo.code);
      setCopiedId(promo.id);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === promo.id ? null : cur));
      }, 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <section
      aria-labelledby="admin-promo-codes-heading"
      className="mt-10 rounded-3xl border border-[#c6a15b]/35 bg-[#171715] p-6 sm:p-7 space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-white/10 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#c6a15b]/40 bg-[#c6a15b]/10 text-[#c6a15b]">
            <Ticket size={18} />
          </div>
          <div>
            <h2
              id="admin-promo-codes-heading"
              className="font-display text-2xl text-[#f4efe6]"
            >
              Promo &amp; WhatsApp Discount Codes
            </h2>
            <p className="text-xs text-[#8e8a82]">
              Create custom coupon codes (e.g. 2%, 5%, or ₹ off) to message repeat customers for Checkout discounts.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200 flex items-center gap-2.5">
          <AlertTriangle size={16} className="shrink-0 text-rose-300" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="rounded-2xl border border-[#c6a15b]/45 bg-[#c6a15b]/10 p-3.5 text-xs text-[#d8c08a] flex items-center gap-2.5">
          <CheckCircle2 size={16} className="shrink-0 text-[#c6a15b]" />
          <span>{notice}</span>
        </div>
      )}

      {/* Create / Edit Promo Code Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-white/10 bg-[#11110f] p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#c6a15b]">
            {editingId ? `Edit Promo Code: ${form.code}` : "Create New Promo Code"}
          </p>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 rounded-xl border border-white/15 px-3 py-1 text-[11px] text-[#c5c1b9] hover:text-[#f4efe6] cursor-pointer"
            >
              <X size={13} />
              <span>Cancel Edit</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <label className="block space-y-1.5 text-xs">
            <span className="uppercase tracking-wider text-[10px] text-[#8e8a82] block">
              Promo Code *
            </span>
            <input
              type="text"
              required
              value={form.code}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""),
                }))
              }
              placeholder="e.g. VIP5"
              className="w-full rounded-xl border border-white/15 bg-[#171715] px-3.5 py-2.5 font-mono text-sm uppercase tracking-wider text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none"
            />
          </label>

          <label className="block space-y-1.5 text-xs">
            <span className="uppercase tracking-wider text-[10px] text-[#8e8a82] block">
              Discount Type
            </span>
            <select
              value={form.discountType}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, discountType: e.target.value }))
              }
              className="w-full rounded-xl border border-white/15 bg-[#171715] px-3.5 py-2.5 text-sm text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none"
            >
              <option value="percent">Percentage (% OFF)</option>
              <option value="flat">Flat Amount (₹ OFF)</option>
            </select>
          </label>

          <label className="block space-y-1.5 text-xs">
            <span className="uppercase tracking-wider text-[10px] text-[#8e8a82] block">
              {form.discountType === "percent" ? "Discount % (1–80) *" : "Discount ₹ *"}
            </span>
            <input
              type="number"
              min="1"
              max={form.discountType === "percent" ? "80" : "50000"}
              required
              value={form.discountValue}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, discountValue: e.target.value }))
              }
              className="font-sans w-full rounded-xl border border-white/15 bg-[#171715] px-3.5 py-2.5 text-sm text-[#f4efe6] tabular-nums focus:border-[#c6a15b] focus:outline-none"
            />
          </label>

          <label className="block space-y-1.5 text-xs">
            <span className="uppercase tracking-wider text-[10px] text-[#8e8a82] block">
              Min Order Subtotal (₹)
            </span>
            <input
              type="number"
              min="0"
              value={form.minSubtotal}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, minSubtotal: e.target.value }))
              }
              placeholder="0 for any order"
              className="font-sans w-full rounded-xl border border-white/15 bg-[#171715] px-3.5 py-2.5 text-sm text-[#f4efe6] tabular-nums focus:border-[#c6a15b] focus:outline-none"
            />
          </label>

          {form.discountType === "percent" && (
            <label className="block space-y-1.5 text-xs">
              <span className="uppercase tracking-wider text-[10px] text-[#8e8a82] block">
                Max Discount Cap (₹, optional)
              </span>
              <input
                type="number"
                min="1"
                value={form.maxDiscountAmount}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, maxDiscountAmount: e.target.value }))
                }
                placeholder="No cap"
                className="font-sans w-full rounded-xl border border-white/15 bg-[#171715] px-3.5 py-2.5 text-sm text-[#f4efe6] tabular-nums focus:border-[#c6a15b] focus:outline-none"
              />
            </label>
          )}

          <label className="block space-y-1.5 text-xs">
            <span className="uppercase tracking-wider text-[10px] text-[#8e8a82] block">
              Total Uses Limit (optional)
            </span>
            <input
              type="number"
              min="1"
              value={form.usageLimit}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, usageLimit: e.target.value }))
              }
              placeholder="Unlimited"
              className="font-sans w-full rounded-xl border border-white/15 bg-[#171715] px-3.5 py-2.5 text-sm text-[#f4efe6] tabular-nums focus:border-[#c6a15b] focus:outline-none"
            />
          </label>

          <label className="block space-y-1.5 text-xs">
            <span className="uppercase tracking-wider text-[10px] text-[#8e8a82] block">
              Per-Customer Limit (optional)
            </span>
            <input
              type="number"
              min="1"
              value={form.perUserLimit}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, perUserLimit: e.target.value }))
              }
              placeholder="e.g. 1 per buyer"
              className="font-sans w-full rounded-xl border border-white/15 bg-[#171715] px-3.5 py-2.5 text-sm text-[#f4efe6] tabular-nums focus:border-[#c6a15b] focus:outline-none"
            />
          </label>

          <label className="block space-y-1.5 text-xs">
            <span className="uppercase tracking-wider text-[10px] text-[#8e8a82] block">
              Expiry Date (optional)
            </span>
            <input
              type="date"
              value={form.expiresAt}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, expiresAt: e.target.value }))
              }
              className="font-sans w-full rounded-xl border border-white/15 bg-[#171715] px-3.5 py-2.5 text-sm text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-center">
          <label className="block space-y-1.5 text-xs">
            <span className="uppercase tracking-wider text-[10px] text-[#8e8a82] block">
              Note for Staff (optional, e.g. Repeat WhatsApp Buyers)
            </span>
            <input
              type="text"
              value={form.description}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, description: e.target.value }))
              }
              placeholder="e.g. 5% off coupon sent via WhatsApp to loyal buyers"
              className="w-full rounded-xl border border-white/15 bg-[#171715] px-3.5 py-2.5 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none"
            />
          </label>

          <div className="flex flex-wrap items-center gap-5 pt-2">
            <label className="inline-flex items-center gap-2 text-xs text-[#d8c08a] cursor-pointer">
              <input
                type="checkbox"
                checked={form.allowStacking}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, allowStacking: e.target.checked }))
                }
                className="accent-[#c6a15b] cursor-pointer"
              />
              <span>Combine with automatic store discount</span>
            </label>

            <label className="inline-flex items-center gap-2 text-xs text-[#f4efe6] cursor-pointer">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, isActive: e.target.checked }))
                }
                className="accent-[#c6a15b] cursor-pointer"
              />
              <span>Active immediately</span>
            </label>
          </div>
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-2xl bg-[#c6a15b] hover:bg-[#d8c08a] text-[#11110f] px-5 py-2.5 text-xs font-semibold uppercase tracking-widest transition disabled:opacity-60 cursor-pointer"
          >
            <Plus size={15} />
            <span>
              {saving
                ? "Saving..."
                : editingId
                ? "Update Promo Code"
                : "Create Promo Code"}
            </span>
          </button>
        </div>
      </form>

      {/* Existing Promo Codes List */}
      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#8e8a82]">
          Active &amp; Saved Promo Codes ({promos.length})
        </p>

        {loading ? (
          <div className="h-20 rounded-2xl border border-white/10 bg-[#11110f] animate-pulse" />
        ) : promos.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#11110f] p-6 text-center text-xs text-[#8e8a82]">
            No promo codes created yet. Create your first code above (for example, <strong className="text-[#d8c08a]">VIP5</strong> for 5% off).
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {promos.map((promo) => {
              const isExpired =
                promo.expiresAt && new Date(promo.expiresAt).getTime() <= nowTs;
              const isExhausted =
                promo.usageLimit != null && promo.usedCount >= promo.usageLimit;
              const statusLabel = !promo.isActive
                ? "Paused"
                : isExpired
                ? "Expired"
                : isExhausted
                ? "Limit Reached"
                : "Active";

              return (
                <div
                  key={promo.id}
                  className="rounded-2xl border border-white/10 bg-[#11110f] p-4 flex flex-col gap-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold tracking-wider text-[#f4efe6] rounded-lg border border-[#c6a15b]/40 bg-[#c6a15b]/10 px-2.5 py-0.5">
                          {promo.code}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                            statusLabel === "Active"
                              ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                              : "border border-amber-500/35 bg-amber-500/10 text-amber-300"
                          }`}
                        >
                          {statusLabel}
                        </span>
                      </div>

                      <p className="mt-1.5 text-sm font-semibold text-[#d8c08a] font-sans tabular-nums">
                        {promo.discountType === "percent"
                          ? `${promo.discountValue}% OFF`
                          : `₹${promo.discountValue} OFF`}
                        {promo.maxDiscountAmount != null && (
                          <span className="text-xs font-normal text-[#8e8a82]">
                            {" "}
                            (up to ₹{promo.maxDiscountAmount})
                          </span>
                        )}
                        {promo.minSubtotal > 0 && (
                          <span className="text-xs font-normal text-[#8e8a82]">
                            {" "}
                            · Min ₹{promo.minSubtotal}
                          </span>
                        )}
                      </p>

                      {promo.description && (
                        <p className="mt-1 text-xs text-[#9a958b]">{promo.description}</p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopy(promo)}
                      className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-[#171715] px-2.5 py-1.5 text-[11px] text-[#e7dfcf] hover:border-[#c6a15b]/60 hover:text-[#c6a15b] transition cursor-pointer shrink-0"
                    >
                      {copiedId === promo.id ? (
                        <>
                          <Check size={12} className="text-emerald-400" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy size={12} />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5 text-[11px] text-[#8e8a82]">
                    <div className="flex flex-wrap items-center gap-2 font-sans tabular-nums">
                      <span>
                        Used: <strong className="text-[#e7dfcf]">{promo.usedCount}</strong>
                        {promo.usageLimit != null ? ` / ${promo.usageLimit}` : " (unlimited)"}
                      </span>
                      {promo.perUserLimit != null && (
                        <span>· {promo.perUserLimit}/buyer</span>
                      )}
                      {promo.expiresAt && (
                        <span>· Exp {toDateInputValue(promo.expiresAt)}</span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(promo)}
                        title={promo.isActive ? "Pause promo code" : "Activate promo code"}
                        className="rounded-lg border border-white/10 bg-[#171715] px-2 py-1 text-[#c5c1b9] hover:border-[#c6a15b]/50 hover:text-[#c6a15b] transition cursor-pointer"
                      >
                        <Power size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEdit(promo)}
                        title="Edit promo code"
                        className="rounded-lg border border-white/10 bg-[#171715] px-2 py-1 text-[#c5c1b9] hover:border-[#c6a15b]/50 hover:text-[#c6a15b] transition cursor-pointer"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(promo)}
                        title="Delete promo code"
                        className="rounded-lg border border-white/10 bg-[#171715] px-2 py-1 text-[#c5c1b9] hover:border-rose-500/50 hover:text-rose-300 transition cursor-pointer"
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
    </section>
  );
}

