import { useState, useMemo } from "react";
import { Layers, Plus, Trash2, Edit2, Check, X } from "lucide-react";
import {
  addAdminDiscoverySetOption,
  updateAdminDiscoverySetOption,
  deleteAdminDiscoverySetOption,
  addOptionSizePrice,
  updateOptionSizePrice,
  deleteOptionSizePrice,
} from "../../services/discoverySetApi";

function formatMl(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return String(val ?? "");
  return Number.isInteger(num) ? `${num}ml` : `${parseFloat(num.toFixed(2))}ml`;
}

/**
 * Simplified Quantity-Wise Size & Price Editor.
 * Each Selection Quantity (e.g. 5 Perfumes, 6 Perfumes, All Perfumes) has its OWN
 * independent list of decant sizes and prices with its own [+ ADD SIZE VARIANT] button.
 */
export default function DiscoverySetMatrixModal({ token, setData, onClose, onSetUpdated, onToast }) {
  const options = useMemo(() => (Array.isArray(setData?.options) ? setData.options : []), [setData]);
  const pricingRows = useMemo(
    () => (Array.isArray(setData?.pricing_matrix) ? setData.pricing_matrix : []),
    [setData]
  );

  // Add Selection Quantity form state
  const [newOptLabel, setNewOptLabel] = useState("");
  const [newOptCount, setNewOptCount] = useState("");
  const [newOptIsAll, setNewOptIsAll] = useState(false);
  const [optBusy, setOptBusy] = useState(false);

  // Per-option inline "Add Size Variant" state
  const [addingForOptId, setAddingForOptId] = useState(null);
  const [addVol, setAddVol] = useState("");
  const [addPrice, setAddPrice] = useState("");
  const [rowBusy, setRowBusy] = useState(false);

  // Inline Edit existing row state
  const [editingPricingId, setEditingPricingId] = useState(null);
  const [editVol, setEditVol] = useState("");
  const [editPrice, setEditPrice] = useState("");

  const rowsForOption = (optionId) =>
    pricingRows
      .filter((r) => r.option_id === optionId)
      .sort((a, b) => Number(a.volume_ml) - Number(b.volume_ml));

  const handleAddOption = async (e) => {
    e.preventDefault();
    if (!newOptIsAll) {
      const count = Number(newOptCount);
      if (!Number.isInteger(count) || count <= 0) {
        onToast("error", "Enter a valid positive perfume count.");
        return;
      }
      if (setData.products?.length > 0 && count > setData.products.length) {
        onToast("error", `This set only has ${setData.products.length} perfumes. Add more perfumes first.`);
        return;
      }
    }
    setOptBusy(true);
    try {
      const defaultLabel = newOptIsAll ? "All Perfumes" : `${newOptCount} Perfumes`;
      const res = await addAdminDiscoverySetOption(token, setData.id, {
        is_all: newOptIsAll,
        required_count: newOptIsAll ? null : Number(newOptCount),
        label: newOptLabel.trim() || defaultLabel,
      });
      onSetUpdated(res.discoverySet);
      setNewOptLabel("");
      setNewOptCount("");
      setNewOptIsAll(false);
      onToast("success", res.message || "Selection quantity added.");
    } catch (err) {
      onToast("error", err.message);
    } finally {
      setOptBusy(false);
    }
  };

  const handleToggleOption = async (opt) => {
    try {
      const res = await updateAdminDiscoverySetOption(token, setData.id, opt.id, {
        is_active: !opt.is_active,
      });
      onSetUpdated(res.discoverySet);
    } catch (err) {
      onToast("error", err.message);
    }
  };

  const handleDeleteOption = async (opt) => {
    if (!window.confirm(`Remove "${opt.label}" and all of its size prices?`)) return;
    try {
      const res = await deleteAdminDiscoverySetOption(token, setData.id, opt.id);
      onSetUpdated(res.discoverySet);
      onToast("success", "Selection quantity removed.");
    } catch (err) {
      onToast("error", err.message);
    }
  };

  const startAddSize = (optionId) => {
    setEditingPricingId(null);
    setAddingForOptId(optionId);
    setAddVol("");
    setAddPrice("");
  };

  const handleSaveNewSize = async (optionId) => {
    const vol = Number(addVol);
    const price = Number(addPrice);
    if (!Number.isFinite(vol) || vol <= 0) {
      onToast("error", "Enter a valid positive decant size (ml).");
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      onToast("error", "Enter a valid positive price (₹).");
      return;
    }
    setRowBusy(true);
    try {
      const res = await addOptionSizePrice(token, setData.id, optionId, {
        volume_ml: vol,
        price,
      });
      onSetUpdated(res.discoverySet);
      setAddingForOptId(null);
      setAddVol("");
      setAddPrice("");
      onToast("success", res.message || "Size variant added.");
    } catch (err) {
      onToast("error", err.message);
    } finally {
      setRowBusy(false);
    }
  };

  const startEditRow = (row) => {
    setAddingForOptId(null);
    setEditingPricingId(row.id);
    setEditVol(String(row.volume_ml));
    setEditPrice(String(row.price));
  };

  const handleSaveEdit = async (optionId, pricingId) => {
    const vol = Number(editVol);
    const price = Number(editPrice);
    if (!Number.isFinite(vol) || vol <= 0) {
      onToast("error", "Enter a valid positive decant size (ml).");
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      onToast("error", "Enter a valid positive price (₹).");
      return;
    }
    setRowBusy(true);
    try {
      const res = await updateOptionSizePrice(token, setData.id, optionId, pricingId, {
        volume_ml: vol,
        price,
      });
      onSetUpdated(res.discoverySet);
      setEditingPricingId(null);
      onToast("success", "Size variant updated.");
    } catch (err) {
      onToast("error", err.message);
    } finally {
      setRowBusy(false);
    }
  };

  const handleRemoveRow = async (optionId, pricingId, volumeMl) => {
    if (!window.confirm(`Remove ${formatMl(volumeMl)} from this selection quantity?`)) return;
    try {
      const res = await deleteOptionSizePrice(token, setData.id, optionId, pricingId);
      onSetUpdated(res.discoverySet);
      onToast("success", "Size variant removed.");
    } catch (err) {
      onToast("error", err.message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden rounded-2xl border border-[#c6a15b]/40 bg-[#151512]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-3">
            <Layers size={18} className="text-[#c6a15b]" />
            <div>
              <h2 className="font-display text-xl text-[#f4efe6]">
                {setData.name} — Selection Quantity & Size Pricing
              </h2>
              <p className="text-[11px] text-[#8e8a82]">
                Configure decant sizes and prices independently for each selection quantity.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#8e8a82] hover:text-[#f4efe6] p-1 cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="overflow-y-auto p-6 space-y-6">
          {/* Quantity Cards */}
          {options.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 bg-[#11110f] p-8 text-center text-xs text-[#8e8a82]">
              No selection quantities configured yet. Add one below (e.g., 5 Perfumes, 6 Perfumes, All Perfumes).
            </div>
          ) : (
            <div className="space-y-5">
              {options.map((opt) => {
                const rows = rowsForOption(opt.id);
                const headingCount = opt.is_all
                  ? setData.products?.length
                    ? `ALL PERFUMES (${setData.products.length})`
                    : "ALL PERFUMES"
                  : opt.label.toUpperCase();

                return (
                  <div
                    key={opt.id}
                    className={`rounded-2xl border bg-[#11110f] overflow-hidden ${
                      opt.is_active ? "border-[#c6a15b]/30" : "border-white/10 opacity-70"
                    }`}
                  >
                    {/* Card Header */}
                    <div className="flex items-center justify-between border-b border-white/10 bg-[#171714] px-5 py-3">
                      <div className="flex items-center gap-3">
                        <h3 className="text-xs font-bold uppercase tracking-[0.2em] text-[#c6a15b]">
                          {headingCount}
                        </h3>
                        <span className="text-[10px] text-[#8e8a82]">
                          {rows.length} {rows.length === 1 ? "size" : "sizes"}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleOption(opt)}
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider cursor-pointer transition ${
                            opt.is_active
                              ? "border-[#c6a15b]/40 bg-[#c6a15b]/15 text-[#d8c08a]"
                              : "border-white/15 bg-white/5 text-[#8e8a82]"
                          }`}
                        >
                          {opt.is_active ? "Active" : "Off"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteOption(opt)}
                          title="Delete selection quantity"
                          className="p-1 text-[#8e8a82] hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    {/* Size-Price Table */}
                    <div className="p-4 space-y-3">
                      {rows.length === 0 && addingForOptId !== opt.id ? (
                        <p className="text-xs text-[#8e8a82] italic px-1">
                          No decant sizes added under this selection quantity yet.
                        </p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs border-collapse">
                            <thead>
                              <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-[#8e8a82]">
                                <th className="py-2 pr-4">Decant Size</th>
                                <th className="py-2 px-4">Price (₹)</th>
                                <th className="py-2 pl-4 text-right">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-white/5">
                              {rows.map((row) => {
                                const isEditing = editingPricingId === row.id;
                                return (
                                  <tr key={row.id}>
                                    <td className="py-2.5 pr-4">
                                      {isEditing ? (
                                        <input
                                          type="number"
                                          step="any"
                                          min="0.5"
                                          value={editVol}
                                          onChange={(e) => setEditVol(e.target.value)}
                                          className="w-24 rounded-lg border border-[#c6a15b]/50 bg-[#171715] px-2.5 py-1 text-xs text-[#f4efe6] focus:outline-none"
                                        />
                                      ) : (
                                        <span className="font-semibold text-[#f4efe6]">
                                          {formatMl(row.volume_ml)}
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-4">
                                      {isEditing ? (
                                        <input
                                          type="number"
                                          min="1"
                                          value={editPrice}
                                          onChange={(e) => setEditPrice(e.target.value)}
                                          className="w-28 rounded-lg border border-[#c6a15b]/50 bg-[#171715] px-2.5 py-1 text-xs font-semibold text-[#c6a15b] focus:outline-none"
                                        />
                                      ) : (
                                        <span className="font-semibold text-[#c6a15b]">
                                          ₹{Number(row.price).toLocaleString("en-IN")}
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-2.5 pl-4 text-right whitespace-nowrap">
                                      {isEditing ? (
                                        <div className="inline-flex items-center gap-1.5">
                                          <button
                                            type="button"
                                            disabled={rowBusy}
                                            onClick={() => handleSaveEdit(opt.id, row.id)}
                                            className="inline-flex items-center gap-1 rounded-lg border border-[#c6a15b] bg-[#c6a15b] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#11110f] cursor-pointer disabled:opacity-50"
                                          >
                                            <Check size={11} /> Save
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setEditingPricingId(null)}
                                            className="rounded-lg border border-white/15 px-2.5 py-1 text-[10px] uppercase tracking-wider text-[#c5c1b9] cursor-pointer"
                                          >
                                            Cancel
                                          </button>
                                        </div>
                                      ) : (
                                        <div className="inline-flex items-center gap-2">
                                          <button
                                            type="button"
                                            onClick={() => startEditRow(row)}
                                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 text-[10px] uppercase tracking-wider text-[#c5c1b9] hover:border-[#c6a15b] hover:text-[#c6a15b] transition cursor-pointer"
                                          >
                                            <Edit2 size={11} /> Edit
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleRemoveRow(opt.id, row.id, row.volume_ml)}
                                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 text-[10px] uppercase tracking-wider text-[#8e8a82] hover:border-red-500/40 hover:text-red-400 transition cursor-pointer"
                                          >
                                            <Trash2 size={11} /> Remove
                                          </button>
                                        </div>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}

                              {/* Inline Add Size Variant Row */}
                              {addingForOptId === opt.id && (
                                <tr className="bg-[#c6a15b]/5">
                                  <td className="py-2.5 pr-4">
                                    <input
                                      type="number"
                                      step="any"
                                      min="0.5"
                                      placeholder="Size (ml)"
                                      value={addVol}
                                      onChange={(e) => setAddVol(e.target.value)}
                                      className="w-24 rounded-lg border border-[#c6a15b]/60 bg-[#171715] px-2.5 py-1.5 text-xs text-[#f4efe6] focus:outline-none"
                                      autoFocus
                                    />
                                  </td>
                                  <td className="py-2.5 px-4">
                                    <input
                                      type="number"
                                      min="1"
                                      placeholder="Price (₹)"
                                      value={addPrice}
                                      onChange={(e) => setAddPrice(e.target.value)}
                                      className="w-28 rounded-lg border border-[#c6a15b]/60 bg-[#171715] px-2.5 py-1.5 text-xs font-semibold text-[#c6a15b] focus:outline-none"
                                    />
                                  </td>
                                  <td className="py-2.5 pl-4 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={rowBusy}
                                        onClick={() => handleSaveNewSize(opt.id)}
                                        className="inline-flex items-center gap-1 rounded-lg border border-[#c6a15b] bg-[#c6a15b] px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#11110f] cursor-pointer disabled:opacity-50"
                                      >
                                        <Check size={11} /> Save
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setAddingForOptId(null)}
                                        className="rounded-lg border border-white/15 px-2.5 py-1 text-[10px] uppercase tracking-wider text-[#c5c1b9] cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {addingForOptId !== opt.id && (
                        <button
                          type="button"
                          onClick={() => startAddSize(opt.id)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#c6a15b]/45 bg-[#c6a15b]/10 px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#d8c08a] hover:bg-[#c6a15b] hover:text-[#11110f] transition cursor-pointer"
                        >
                          <Plus size={12} /> Add Size Variant
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Add Custom Selection Quantity Bar */}
          <div className="rounded-2xl border border-white/10 bg-[#11110f] p-4 space-y-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#c6a15b]">
              Add Custom Selection Quantity
            </h3>
            <form onSubmit={handleAddOption} className="flex flex-wrap items-end gap-3">
              <div className="w-40">
                <label className="block text-[10px] text-[#8e8a82] mb-1">Display Label</label>
                <input
                  type="text"
                  value={newOptLabel}
                  onChange={(e) => setNewOptLabel(e.target.value)}
                  placeholder="e.g. 5 Perfumes"
                  className="w-full rounded-lg border border-white/15 bg-[#171715] px-2.5 py-1.5 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none"
                />
              </div>
              <div className="w-28">
                <label className="block text-[10px] text-[#8e8a82] mb-1">Count</label>
                <input
                  type="number"
                  min="1"
                  disabled={newOptIsAll}
                  required={!newOptIsAll}
                  value={newOptIsAll ? "" : newOptCount}
                  onChange={(e) => setNewOptCount(e.target.value)}
                  placeholder={newOptIsAll ? "All" : "e.g. 5"}
                  className="w-full rounded-lg border border-white/15 bg-[#171715] px-2.5 py-1.5 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none disabled:opacity-40"
                />
              </div>
              <label className="inline-flex items-center gap-1.5 pb-1.5 text-[11px] text-[#c5c1b9] cursor-pointer">
                <input
                  type="checkbox"
                  checked={newOptIsAll}
                  onChange={(e) => setNewOptIsAll(e.target.checked)}
                  className="accent-[#c6a15b]"
                />
                All Perfumes
              </label>
              <button
                type="submit"
                disabled={optBusy}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#c6a15b] bg-[#c6a15b] px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#11110f] hover:bg-[#d8c08a] transition cursor-pointer disabled:opacity-50"
              >
                <Plus size={12} /> Add Quantity
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
