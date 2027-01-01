import { useEffect, useState, useMemo, useRef } from "react";
import { Link, useParams } from "react-router-dom";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Layers,
  ShoppingBag,
  ExternalLink,
  AlertCircle,
  Droplets,
} from "lucide-react";
import Container from "../components/ui/Container";
import { useCart } from "../context/CartContext";
import { fetchDiscoverySetBySlug, fetchDiscoverySetsStatus } from "../services/discoverySetApi";

function formatMl(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return "";
  return Number.isInteger(num) ? `${num}ml` : `${parseFloat(num.toFixed(2))}ml`;
}

export default function DiscoverySetDetail() {
  const { slug } = useParams();
  const { addDiscoverySetToCart } = useCart();
  const shouldReduceMotion = useReducedMotion();
  const lineupRef = useRef(null);

  const [setData, setSetData] = useState(null);
  const [comingSoon, setComingSoon] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedOptionKey, setSelectedOptionKey] = useState("");
  const [selectedSizeId, setSelectedSizeId] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [pendingOptionWarning, setPendingOptionWarning] = useState(null);
  const [lineupScroll, setLineupScroll] = useState({
    canLeft: false,
    canRight: false,
    scrollable: false,
  });

  useEffect(() => {
    if (setData?.name) {
      document.title = `${setData.name} — Discovery Set | The Decant Bar`;
    } else {
      document.title = "Discovery Set | The Decant Bar";
    }
  }, [setData?.name]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const statusInfo = await fetchDiscoverySetsStatus();
        if (!active) return;
        const isComingSoon = Boolean(statusInfo?.comingSoon);
        setComingSoon(isComingSoon);

        if (isComingSoon) {
          // Keep sets held cleanly while Coming Soon without loading configurator/purchase state
          return;
        }

        const data = await fetchDiscoverySetBySlug(slug);
        if (!active) return;
        setError("");
        setSetData(data);

        const opts = Array.isArray(data.options) ? data.options.filter((o) => o.is_active) : [];

        if (opts.length > 0) {
          const first = opts[0];
          setSelectedOptionKey(first.option_key);
          setSelectedIds(
            first.is_all && Array.isArray(data.products) ? data.products.map((p) => p.id) : []
          );
        } else {
          const legacyAllowed = Array.isArray(data.allowed_quantities) ? data.allowed_quantities : [];
          if (legacyAllowed.length > 0) {
            const k = String(legacyAllowed[0]).toLowerCase();
            setSelectedOptionKey(k);
            setSelectedIds(k === "all" && Array.isArray(data.products) ? data.products.map((p) => p.id) : []);
          } else {
            setSelectedOptionKey("");
            setSelectedIds([]);
          }
        }

        setSelectedSizeId(null);
      } catch (err) {
        if (active) setError(err.message || "Discovery set not found.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [slug]);

  const products = useMemo(() => (Array.isArray(setData?.products) ? setData.products : []), [setData]);
  const allSizes = useMemo(() => (Array.isArray(setData?.sizes) ? setData.sizes.filter((s) => s.is_active) : []), [setData]);
  const pricingMatrix = useMemo(() => (Array.isArray(setData?.pricing_matrix) ? setData.pricing_matrix : []), [setData]);

  // Normalize options from dynamic discovery_set_options (fallback to legacy allowed_quantities)
  const options = useMemo(() => {
    if (Array.isArray(setData?.options) && setData.options.length > 0) {
      return setData.options.filter((o) => o.is_active);
    }
    const legacy = Array.isArray(setData?.allowed_quantities) ? setData.allowed_quantities : [];
    return legacy.map((q, idx) => {
      const key = String(q).toLowerCase();
      const isAll = key === "all";
      return {
        id: null,
        option_key: key,
        label: isAll ? `All Perfumes (${products.length})` : `Pick ${key}`,
        required_count: isAll ? null : Number(key),
        is_all: isAll,
        display_order: idx,
      };
    });
  }, [setData, products.length]);

  const activeOption = useMemo(
    () => options.find((o) => o.option_key === selectedOptionKey) || null,
    [options, selectedOptionKey]
  );

  // ONLY show sizes that have an active price configured under the currently selected option!
  const sizes = useMemo(() => {
    if (!activeOption?.id) return [];
    const allowedMap = new Map(
      pricingMatrix
        .filter((m) => m.option_id === activeOption.id && m.is_active)
        .map((m) => [m.size_id, m])
    );
    return allSizes
      .filter((s) => allowedMap.has(s.id))
      .sort((a, b) => Number(a.volume_ml) - Number(b.volume_ml));
  }, [activeOption, allSizes, pricingMatrix]);

  const activeSize = useMemo(() => {
    if (sizes.length === 0 || selectedSizeId === null) return null;
    return sizes.find((s) => s.id === selectedSizeId) || null;
  }, [sizes, selectedSizeId]);

  const requiredCount = useMemo(() => {
    if (!activeOption) return 0;
    return activeOption.is_all ? products.length : Number(activeOption.required_count) || 0;
  }, [activeOption, products.length]);

  const isAllMode = Boolean(activeOption?.is_all);
  const requiresSize = true;

  // Lookup price strictly from saved size-wise pricing_matrix (no legacy flat pricing fallback)
  const configuredPrice = useMemo(() => {
    if (!activeOption?.id || !activeSize) return null;
    const cell = pricingMatrix.find(
      (m) => m.option_id === activeOption.id && m.size_id === activeSize.id && m.is_active
    );
    if (!cell) return null;
    const p = Number(cell.price);
    return Number.isFinite(p) && p > 0 ? p : null;
  }, [activeOption, activeSize, pricingMatrix]);

  // Price range per option card strictly from saved size-wise pricing_matrix
  const getOptionPriceSummary = (opt) => {
    if (!opt?.id) return "Sizes TBD";
    const vals = pricingMatrix
      .filter((m) => m.option_id === opt.id && m.is_active && allSizes.some((s) => s.id === m.size_id))
      .map((m) => Number(m.price))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (vals.length === 0) return "No sizes configured";
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    return min === max
      ? `₹${min.toLocaleString("en-IN")}`
      : `₹${min.toLocaleString("en-IN")} – ₹${max.toLocaleString("en-IN")}`;
  };

  // Price for a specific size given the currently selected option
  const getSizePrice = (size) => {
    if (!activeOption?.id) return null;
    const cell = pricingMatrix.find(
      (m) => m.option_id === activeOption.id && m.size_id === size.id && m.is_active
    );
    if (!cell) return null;
    const p = Number(cell.price);
    return Number.isFinite(p) && p > 0 ? p : null;
  };

  const totalVolumeMl =
    activeSize && selectedIds.length > 0
      ? Math.round(selectedIds.length * Number(activeSize.volume_ml) * 100) / 100
      : null;

  const hasEnoughProducts = requiredCount > 0 && products.length >= requiredCount;
  const canPurchase =
    Boolean(setData) &&
    Boolean(activeOption) &&
    (!requiresSize || Boolean(activeSize)) &&
    configuredPrice !== null &&
    hasEnoughProducts &&
    selectedIds.length === requiredCount;

  const handleOptionSelect = (opt) => {
    setPendingOptionWarning(null);
    // Reset selectedSizeId if that size is not configured under the newly chosen option
    const nextOptionHasSelectedSize =
      selectedSizeId !== null &&
      opt?.id &&
      pricingMatrix.some((m) => m.option_id === opt.id && m.size_id === selectedSizeId && m.is_active);
    if (!nextOptionHasSelectedSize) {
      setSelectedSizeId(null);
    }
    if (opt.is_all) {
      setSelectedOptionKey(opt.option_key);
      setSelectedIds(products.map((p) => p.id));
      return;
    }
    const limit = Number(opt.required_count) || 0;
    if (selectedIds.length > limit) {
      // Never silently discard selected perfumes — prompt the user
      setPendingOptionWarning({ opt, limit, excess: selectedIds.length - limit });
      return;
    }
    setSelectedOptionKey(opt.option_key);
  };

  const confirmResetForOption = () => {
    if (!pendingOptionWarning) return;
    setSelectedOptionKey(pendingOptionWarning.opt.option_key);
    setSelectedIds([]);
    setPendingOptionWarning(null);
  };

  const toggleProductSelection = (productId) => {
    if (!requiredCount || isAllMode) return;
    setSelectedIds((prev) => {
      if (prev.includes(productId)) return prev.filter((id) => id !== productId);
      if (prev.length >= requiredCount) return prev;
      return [...prev, productId];
    });
  };

  const handleAddToBag = () => {
    if (comingSoon || !canPurchase) return;
    const chosen = products.filter((p) => selectedIds.includes(p.id));
    addDiscoverySetToCart(setData, chosen, activeOption.option_key, configuredPrice, {
      optionId: activeOption.id,
      optionLabel: activeOption.label,
      sizeId: activeSize?.id ?? null,
      selectedSizeMl: activeSize ? Number(activeSize.volume_ml) : null,
      selectedSizeLabel: activeSize ? activeSize.label : null,
      totalVolumeMl,
    });
  };

  const updateLineupScroll = () => {
    const el = lineupRef.current;
    if (!el) return;
    const scrollable = el.scrollWidth > el.clientWidth + 6;
    const canLeft = el.scrollLeft > 6;
    const canRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 6;
    setLineupScroll((prev) =>
      prev.scrollable === scrollable && prev.canLeft === canLeft && prev.canRight === canRight
        ? prev
        : { scrollable, canLeft, canRight }
    );
  };

  useEffect(() => {
    const el = lineupRef.current;
    if (!el) return undefined;
    updateLineupScroll();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateLineupScroll) : null;
    ro?.observe(el);
    window.addEventListener("resize", updateLineupScroll);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", updateLineupScroll);
    };
  }, [setData, loading]);

  const scrollLineup = (dir) => {
    const el = lineupRef.current;
    if (!el) return;
    const step = Math.max(260, Math.round(el.clientWidth * 0.72));
    el.scrollBy({ left: dir * step, behavior: "smooth" });
  };

  if (loading) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center bg-[#11110f]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#c6a15b] border-t-transparent" />
      </div>
    );
  }

  if (comingSoon) {
    return (
      <div className="min-h-[75vh] bg-[#11110f] text-[#f4efe6] flex items-center">
        <Container className="py-16 sm:py-24">
          <div className="mx-auto max-w-xl rounded-3xl border border-[#c6a15b]/35 bg-[#151512] p-8 sm:p-12 text-center shadow-[0_24px_60px_rgba(0,0,0,0.6)]">
            <div className="mx-auto inline-flex items-center gap-2 rounded-full border border-[#c6a15b]/55 bg-[#c6a15b]/10 px-4 py-1.5 text-[10px] font-semibold uppercase tracking-[0.24em] text-[#e6d19a]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#c6a15b] animate-pulse" />
              <span>Coming Soon</span>
            </div>

            <div className="mx-auto mt-6 flex h-14 w-14 items-center justify-center rounded-full border border-[#c6a15b]/30 bg-[#c6a15b]/10 text-[#c6a15b]">
              <Layers size={26} strokeWidth={1.6} />
            </div>

            <h1 className="mt-5 font-display text-3xl sm:text-4xl text-[#f4efe6]">
              Discovery Sets Are Launching Soon
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#a8a093]">
              We&apos;re putting the finishing touches on our curated fragrance flights. All sets remain preserved and will be available to explore and order shortly.
            </p>

            <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
              <Link
                to="/discovery-sets"
                className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-2xl border border-[#c6a15b] bg-[#c6a15b] px-6 py-3 text-xs font-semibold uppercase tracking-[0.18em] text-[#11110f] transition hover:bg-[#d8c08a]"
              >
                <ArrowLeft size={14} />
                Back to Discovery Sets
              </Link>
              <Link
                to="/products"
                className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/[0.03] px-6 py-3 text-xs font-semibold uppercase tracking-[0.18em] text-[#f4efe6] transition hover:border-[#c6a15b]/60 hover:text-[#d8c08a]"
              >
                Browse Decants
              </Link>
            </div>
          </div>
        </Container>
      </div>
    );
  }

  if (error || !setData) {
    return (
      <Container className="py-24 text-center">
        <Layers size={36} className="mx-auto mb-4 text-[#c6a15b]/60" />
        <h1 className="font-display text-3xl text-[#f4efe6]">Discovery Set Not Found</h1>
        <p className="mt-2 text-sm text-[#8e8a82]">{error || "This discovery set may no longer be active."}</p>
        <Link
          to="/discovery-sets"
          className="mt-6 inline-flex items-center gap-2 rounded-2xl border border-[#c6a15b] bg-[#c6a15b] px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.2em] text-[#11110f] hover:bg-[#d8c08a] transition"
        >
          <ArrowLeft size={14} />
          Back to Discovery Sets
        </Link>
      </Container>
    );
  }

  return (
    <div className="min-h-screen bg-[#11110f] text-[#f4efe6]">
      <Container className="py-10 sm:py-14 lg:py-16">
        {/* Back Breadcrumb */}
        <Link
          to="/discovery-sets"
          className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-[#8e8a82] hover:text-[#c6a15b] transition mb-8"
        >
          <ArrowLeft size={14} />
          <span>All Discovery Sets</span>
        </Link>

        {/* Page Hero Header */}
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: "easeOut" }}
          className="max-w-3xl"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-[#c6a15b]/35 bg-[#c6a15b]/10 px-3.5 py-1 text-[10px] font-semibold uppercase tracking-[0.24em] text-[#d8c08a] mb-3">
            <Layers size={11} />
            <span>Curated Discovery Set · {products.length} Perfumes</span>
          </div>
          <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl text-[#f4efe6] tracking-tight">
            {setData.name}
          </h1>
          {setData.description && (
            <p className="mt-4 text-sm sm:text-base text-[#a39e93] leading-relaxed border-l-2 border-[#c6a15b] pl-4">
              {setData.description}
            </p>
          )}
        </motion.div>

        {/* 1. Horizontal Perfume Lineup Centerpiece */}
        <section className="mt-10 sm:mt-12">
          <div className="mb-5">
            <h2 className="text-xs font-semibold uppercase tracking-[0.24em] text-[#c6a15b]">
              Fragrance Lineup
            </h2>
            <p className="mt-1 text-xs text-[#8e8a82]">
              Swipe or use the side arrows to explore all {products.length} bottles. Click <strong className="text-[#c5c1b9]">View Details</strong> for notes & reviews, or <strong className="text-[#c5c1b9]">Select</strong> to add to your set.
            </p>
          </div>

          {products.length === 0 ? (
            <div className="rounded-3xl border border-white/10 bg-[#151512] p-12 text-center text-sm text-[#8e8a82]">
              Perfumes are being curated for this set. Check back soon.
            </div>
          ) : (
            <div className="relative">
              {lineupScroll.scrollable && (
                <>
                  <button
                    type="button"
                    onClick={() => scrollLineup(-1)}
                    disabled={!lineupScroll.canLeft}
                    aria-label="Scroll lineup left"
                    className="absolute left-1.5 sm:-left-4 top-[38%] -translate-y-1/2 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-[#c6a15b]/55 bg-[#11110f]/85 text-[#f4efe6] shadow-[0_8px_24px_rgba(0,0,0,0.75)] backdrop-blur-md transition hover:border-[#c6a15b] hover:bg-[#c6a15b] hover:text-[#11110f] disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                  >
                    <ChevronLeft size={18} strokeWidth={2} />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollLineup(1)}
                    disabled={!lineupScroll.canRight}
                    aria-label="Scroll lineup right"
                    className="absolute right-1.5 sm:-right-4 top-[38%] -translate-y-1/2 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-[#c6a15b]/55 bg-[#11110f]/85 text-[#f4efe6] shadow-[0_8px_24px_rgba(0,0,0,0.75)] backdrop-blur-md transition hover:border-[#c6a15b] hover:bg-[#c6a15b] hover:text-[#11110f] disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                  >
                    <ChevronRight size={18} strokeWidth={2} />
                  </button>
                </>
              )}

              <div
                ref={lineupRef}
                onScroll={updateLineupScroll}
                className="flex gap-5 overflow-x-auto pb-5 pt-2 px-1 snap-x snap-mandatory scroll-smooth [scrollbar-width:thin] [scrollbar-color:#c6a15b44_transparent]"
              >
              {products.map((product, idx) => {
                const isSelected = selectedIds.includes(product.id);
                const disableSelect = !isSelected && !isAllMode && selectedIds.length >= requiredCount;

                return (
                  <motion.div
                    key={product.id}
                    initial={shouldReduceMotion ? false : { opacity: 0, y: 18 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.4,
                      delay: shouldReduceMotion ? 0 : Math.min(idx * 0.05, 0.4),
                      ease: "easeOut",
                    }}
                    whileHover={shouldReduceMotion ? undefined : { y: -5 }}
                    className={`group relative flex flex-col shrink-0 snap-start w-[260px] sm:w-[300px] lg:w-[320px] rounded-3xl border bg-gradient-to-b from-[#191916] to-[#131311] p-4 sm:p-5 transition-all duration-300 ${
                      isSelected
                        ? "border-[#c6a15b] shadow-[0_0_24px_rgba(198,161,91,0.22)] ring-1 ring-[#c6a15b]/40"
                        : "border-white/10 hover:border-[#c6a15b]/45"
                    }`}
                  >
                    {isSelected && (
                      <div className="absolute right-3.5 top-3.5 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-[#c6a15b] text-[#11110f] shadow-md">
                        <Check size={13} strokeWidth={2.5} />
                      </div>
                    )}

                    <Link to={`/product/${product.id}`} className="flex flex-1 flex-col">
                      <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-[#11110f] flex items-center justify-center p-3">
                        {product.image_url ? (
                          <img
                            src={product.image_url}
                            alt={product.name}
                            className="h-full w-full object-contain transition-transform duration-500 group-hover:scale-105"
                            loading="lazy"
                          />
                        ) : (
                          <Layers size={30} className="text-[#c6a15b]/40" />
                        )}
                      </div>

                      <div className="mt-3.5 text-center">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#c6a15b] truncate">
                          {product.brand || product.category || "Fragrance"}
                        </p>
                        <p className="mt-1 font-display text-[15px] text-[#f4efe6] group-hover:text-[#d8c08a] transition line-clamp-2 min-h-[2.5em]">
                          {product.name}
                        </p>
                        <span className="mt-1 inline-flex items-center gap-1 text-[10px] text-[#8e8a82] group-hover:text-[#c6a15b] transition">
                          View Details <ExternalLink size={10} />
                        </span>
                      </div>
                    </Link>

                    {requiredCount > 0 && !isAllMode && (
                      <button
                        type="button"
                        onClick={() => toggleProductSelection(product.id)}
                        disabled={disableSelect}
                        className={`mt-3.5 w-full inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                          isSelected
                            ? "border-[#c6a15b] bg-[#c6a15b] text-[#11110f]"
                            : "border-white/15 bg-[#1b1b18] text-[#c5c1b9] hover:border-[#c6a15b]/70 hover:text-[#f4efe6]"
                        }`}
                      >
                        {isSelected ? (
                          <>
                            <Check size={12} /> Selected
                          </>
                        ) : (
                          "Select Perfume"
                        )}
                      </button>
                    )}
                  </motion.div>
                );
              })}
              </div>
            </div>
          )}
        </section>

        {/* 2. Interactive Configuration Panel */}
        <section className="mt-10 rounded-3xl border border-[#c6a15b]/25 bg-gradient-to-br from-[#171714] to-[#121210] p-6 sm:p-8 shadow-[0_20px_50px_rgba(0,0,0,0.45)]">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Left: Quantity + Size + Selection Status */}
            <div className="lg:col-span-8 space-y-7">
              {/* Step A: Quantity Options */}
              <div>
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#c6a15b] mb-3">
                  1. Choose Set Size
                </h2>
                {options.length === 0 ? (
                  <p className="text-sm text-[#8e8a82]">
                    Selection options for this set are being configured. Browse the lineup above in the meantime.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {options.map((opt) => {
                      const isActive = selectedOptionKey === opt.option_key;
                      return (
                        <button
                          key={opt.option_key}
                          type="button"
                          onClick={() => handleOptionSelect(opt)}
                          className={`rounded-2xl border px-4 py-3 text-left transition-all duration-200 cursor-pointer ${
                            isActive
                              ? "border-[#c6a15b] bg-[#c6a15b]/15 text-[#f4efe6] shadow-[0_0_16px_rgba(198,161,91,0.2)]"
                              : "border-white/12 bg-[#11110f] text-[#c5c1b9] hover:border-[#c6a15b]/50"
                          }`}
                        >
                          <span className="block text-xs font-semibold uppercase tracking-wider">
                            {opt.label}
                          </span>
                          <span className="block text-[11px] text-[#c6a15b] mt-1 font-medium">
                            {getOptionPriceSummary(opt)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Friendly excess-selection warning (never silently discards user picks) */}
                <AnimatePresence>
                  {pendingOptionWarning && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      className="mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-200"
                    >
                      <div className="flex items-start gap-2">
                        <AlertCircle size={15} className="shrink-0 mt-0.5 text-amber-300" />
                        <span>
                          You have <strong>{selectedIds.length}</strong> perfumes selected, which exceeds{" "}
                          <strong>{pendingOptionWarning.opt.label}</strong> ({pendingOptionWarning.limit}). Remove{" "}
                          {pendingOptionWarning.excess} from the lineup above or reset your selection.
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={confirmResetForOption}
                          className="rounded-lg border border-amber-400/60 bg-amber-500/20 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider hover:bg-amber-400 hover:text-[#11110f] transition cursor-pointer"
                        >
                          Reset & Switch
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingOptionWarning(null)}
                          className="rounded-lg border border-white/15 px-2.5 py-1 text-[10px] uppercase tracking-wider text-[#c5c1b9] cursor-pointer"
                        >
                          Keep
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Step B: Choose Your Decant Size (Dynamic from DB, scoped to selected option) */}
              {activeOption && (
                <div>
                  <h2 className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#c6a15b] mb-3 flex items-center gap-1.5">
                    <Droplets size={13} />
                    <span>2. Choose Your Decant Size</span>
                  </h2>
                  {sizes.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-white/15 bg-[#11110f] px-4 py-4 text-xs text-[#8e8a82]">
                      No decant sizes have been configured for <strong className="text-[#c5c1b9]">{activeOption.label}</strong> yet.
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2.5">
                      {sizes.map((size) => {
                        const isActive = activeSize?.id === size.id;
                        const cellPrice = getSizePrice(size);
                        return (
                          <button
                            key={size.id}
                            type="button"
                            onClick={() => setSelectedSizeId(size.id)}
                            className={`rounded-2xl border px-4 py-2.5 text-center transition-all duration-200 cursor-pointer min-w-[112px] ${
                              isActive
                                ? "border-[#c6a15b] bg-[#c6a15b]/18 text-[#f4efe6] shadow-[0_0_14px_rgba(198,161,91,0.2)]"
                                : "border-white/12 bg-[#11110f] text-[#c5c1b9] hover:border-[#c6a15b]/50"
                            }`}
                          >
                            <span className="block text-xs font-semibold uppercase tracking-wider">
                              {size.label || formatMl(size.volume_ml)}
                            </span>
                            <span className="block text-[11px] mt-0.5 text-[#c6a15b] font-medium">
                              {cellPrice !== null ? `₹${cellPrice.toLocaleString("en-IN")}` : "N/A"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <p className="mt-2 text-[11px] text-[#8e8a82]">
                    All perfumes inside one discovery set will be poured in the same selected volume.
                  </p>
                </div>
              )}

              {/* Step C: Selected Perfumes Counter & Chips */}
              {requiredCount > 0 && (
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#a39e93]">
                      Selected Perfumes:{" "}
                      <motion.span
                        key={selectedIds.length}
                        initial={shouldReduceMotion ? false : { scale: 1.25, color: "#c6a15b" }}
                        animate={{ scale: 1, color: "#f4efe6" }}
                        className="inline-block font-semibold text-[#f4efe6]"
                      >
                        {selectedIds.length} / {requiredCount}
                      </motion.span>
                    </span>
                    {!isAllMode && selectedIds.length < requiredCount && (
                      <span className="text-[#c6a15b] font-medium">
                        Select {requiredCount - selectedIds.length} more
                      </span>
                    )}
                  </div>

                  {selectedIds.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {products
                        .filter((p) => selectedIds.includes(p.id))
                        .map((p) => (
                          <span
                            key={p.id}
                            className="inline-flex items-center gap-2 rounded-full border border-[#c6a15b]/35 bg-[#c6a15b]/10 pl-1.5 pr-3 py-1 text-[11px] text-[#f4efe6]"
                          >
                            {p.image_url && (
                              <img src={p.image_url} alt="" className="h-5 w-5 rounded-full object-contain bg-black/40" />
                            )}
                            <span>{p.name}</span>
                          </span>
                        ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right: Purchase Summary Card */}
            <div className="lg:col-span-4">
              <div className="rounded-2xl border border-white/10 bg-[#11110f] p-5 sm:p-6 space-y-4">
                <h3 className="font-display text-xl text-[#f4efe6] border-b border-white/10 pb-3">
                  {setData.name}
                </h3>

                <dl className="space-y-2.5 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-[#8e8a82]">Selection</dt>
                    <dd className="text-[#f4efe6] font-medium">{activeOption?.label || "—"}</dd>
                  </div>
                  {requiresSize && (
                    <div className="flex justify-between">
                      <dt className="text-[#8e8a82]">Decant size</dt>
                      <dd className="text-[#f4efe6] font-medium">
                        {activeSize ? `${activeSize.label || formatMl(activeSize.volume_ml)} each` : "—"}
                      </dd>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <dt className="text-[#8e8a82]">Selected perfumes</dt>
                    <dd className="text-[#f4efe6] font-medium">{selectedIds.length}</dd>
                  </div>
                  {totalVolumeMl !== null && (
                    <div className="flex justify-between">
                      <dt className="text-[#8e8a82]">Total decant volume</dt>
                      <dd className="text-[#c6a15b] font-semibold">{formatMl(totalVolumeMl)}</dd>
                    </div>
                  )}
                </dl>

                <div className="border-t border-white/10 pt-4 flex items-baseline justify-between">
                  <span className="text-[11px] uppercase tracking-[0.2em] text-[#8e8a82]">
                    Set Price
                  </span>
                  <motion.span
                    key={configuredPrice ?? "na"}
                    initial={shouldReduceMotion ? false : { opacity: 0.4, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="font-display text-3xl text-[#c6a15b]"
                  >
                    {configuredPrice !== null
                      ? `₹${configuredPrice.toLocaleString("en-IN")}`
                      : "Unavailable"}
                  </motion.span>
                </div>

                <button
                  type="button"
                  disabled={!canPurchase}
                  onClick={handleAddToBag}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-2xl border border-[#c6a15b] bg-[#c6a15b] px-5 py-3.5 text-xs font-semibold uppercase tracking-[0.2em] text-[#11110f] transition hover:bg-[#d8c08a] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-md"
                >
                  <ShoppingBag size={15} />
                  <span>Add Set to Bag</span>
                </button>

                {!canPurchase && (
                  <p className="text-[11px] text-[#8e8a82] text-center">
                    {!activeOption
                      ? "Choose a set size to continue."
                      : requiresSize && !activeSize
                      ? "Choose a decant size to continue."
                      : configuredPrice === null
                      ? "This combination is currently unavailable."
                      : !hasEnoughProducts
                      ? "Not enough perfumes in this set for this option."
                      : `Select ${requiredCount - selectedIds.length} more perfume(s) above.`}
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>
      </Container>
    </div>
  );
}
