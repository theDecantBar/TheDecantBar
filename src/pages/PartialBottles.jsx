import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Droplets, PackageCheck, ShoppingBag, Check, Sparkles, ArrowRight } from "lucide-react";
import Container from "../components/ui/Container";
import ProductImage from "../components/common/ProductImage";
import { SquashAddButton } from "../components/common/MotionButtons";
import { getPartialBottles } from "../services/api";
import { useCart } from "../context/CartContext";

function formatInr(value) {
  return `₹${Number(value || 0).toLocaleString("en-IN")}`;
}

export default function PartialBottles() {
  const navigate = useNavigate();
  const { addPartialBottleToCart } = useCart();
  const [bottles, setBottles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filterMode, setFilterMode] = useState("all");
  const [addedId, setAddedId] = useState(null);

  useEffect(() => {
    document.title = "Partial Bottles (Leftover Authentic Flacons) — The Decant Bar";
    let active = true;
    (async () => {
      try {
        setLoading(true);
        const data = await getPartialBottles();
        if (active) {
          setBottles(Array.isArray(data) ? data : []);
          setError("");
        }
      } catch (err) {
        if (active) {
          setError(err.message || "Unable to load partial bottles right now.");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const categories = useMemo(() => {
    const unique = new Set();
    bottles.forEach((b) => {
      if (b.category && String(b.category).trim()) {
        unique.add(String(b.category).trim());
      }
    });
    return Array.from(unique);
  }, [bottles]);

  const filteredBottles = useMemo(() => {
    return bottles.filter((b) => {
      if (filterMode === "in_stock") return Number(b.stock) > 0;
      if (filterMode === "with_box") return Boolean(b.boxIncluded);
      if (filterMode.startsWith("cat:")) {
        return String(b.category || "").trim() === filterMode.slice(4);
      }
      return true;
    });
  }, [bottles, filterMode]);

  const handleAdd = (event, bottle) => {
    event?.stopPropagation();
    const ok = addPartialBottleToCart(bottle);
    if (!ok) return;
    setAddedId(bottle.id);
    window.setTimeout(() => {
      setAddedId((prev) => (prev === bottle.id ? null : prev));
    }, 1500);
  };

  const handleCardClick = (event, bottleId) => {
    if (event.target.closest("button, a, input, select, textarea, [data-interactive='true']")) {
      return;
    }
    const targetUrl = `/partial-bottles/${bottleId}`;
    if (event.metaKey || event.ctrlKey || event.shiftKey) {
      window.open(targetUrl, "_blank");
      return;
    }
    navigate(targetUrl);
  };

  return (
    <div className="min-h-screen bg-[#11110f] text-[#f4efe6] overflow-x-clip">
      <Container className="py-10 sm:py-14 lg:py-16">
        {/* Header (aligned with Retail Packs styling) */}
        <div className="mb-8 sm:mb-10 text-center max-w-2xl mx-auto">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#c6a15b]/30 bg-[#c6a15b]/10 px-3.5 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#c6a15b] mb-3">
            <Droplets size={12} />
            <span>Leftover Authentic Flacons</span>
          </div>
          <h1 className="font-display text-[clamp(2rem,4.5vw,3.5rem)] leading-[1.08] text-[#f4efe6] tracking-tight">
            Partial Bottles
          </h1>
          <p className="mt-2.5 text-sm sm:text-[15px] text-[#8e8a82] leading-relaxed">
            Remaining original retail bottles from our decanting bar — click any bottle to view full fragrance notes, fill level, and batch details.
          </p>
        </div>

        {/* Filter Pills */}
        {!loading && !error && bottles.length > 0 && (
          <div className="mb-8 flex flex-wrap items-center justify-center gap-2.5">
            {[
              { id: "all", label: `All (${bottles.length})` },
              {
                id: "in_stock",
                label: `In Stock Only (${bottles.filter((b) => Number(b.stock) > 0).length})`,
              },
              {
                id: "with_box",
                label: `With Box (${bottles.filter((b) => b.boxIncluded).length})`,
              },
              ...categories.map((cat) => ({ id: `cat:${cat}`, label: cat })),
            ].map((pill) => {
              const active = filterMode === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setFilterMode(pill.id)}
                  className={`rounded-full px-4 py-1.5 text-xs font-medium tracking-wide transition-all border cursor-pointer ${
                    active
                      ? "border-[#c6a15b] bg-[#c6a15b] text-[#0e0e0c]"
                      : "border-white/15 bg-[#161613] text-[#c8c2b6] hover:border-[#c6a15b]/50 hover:text-[#f4efe6]"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Loading State */}
        {loading && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="h-[390px] rounded-2xl border border-white/10 bg-[#151512] animate-pulse"
              />
            ))}
          </div>
        )}

        {/* Error State */}
        {!loading && error && (
          <div className="mx-auto max-w-md rounded-2xl border border-[#c6a15b]/30 bg-[#171715] p-8 text-center">
            <p className="text-sm text-[#d8c08a]">{error}</p>
          </div>
        )}

        {/* Empty State */}
        {!loading && !error && filteredBottles.length === 0 && (
          <div className="mx-auto max-w-lg rounded-2xl border border-white/10 bg-[#141412] p-10 text-center">
            <Droplets size={30} className="mx-auto mb-3 text-[#c6a15b]/80" />
            <h2 className="font-display text-2xl text-[#f4efe6]">
              {bottles.length === 0
                ? "No partial bottles listed right now"
                : "No partial bottles match this filter"}
            </h2>
            <p className="mt-2 text-sm text-[#8e8a82] leading-relaxed">
              {bottles.length === 0
                ? "Our leftover decanting flacons sell quickly as one-of-a-kind drops. Check back soon or explore our freshly poured decants."
                : "Try selecting All to view every available partial flacon."}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              {bottles.length > 0 && filterMode !== "all" && (
                <button
                  type="button"
                  onClick={() => setFilterMode("all")}
                  className="rounded-full border border-[#c6a15b]/40 px-5 py-2.5 text-xs uppercase tracking-[0.15em] text-[#c6a15b] hover:bg-[#c6a15b]/10 transition-colors cursor-pointer"
                >
                  Show All
                </button>
              )}
              <Link
                to="/shop"
                className="inline-flex items-center gap-2 rounded-full bg-[#c6a15b] px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.15em] text-[#0e0e0c] hover:bg-[#d8b46d] transition-colors"
              >
                Explore Decants <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        )}

        {/* Cards Grid (Compact ProductCard proportions + click to open full description) */}
        {!loading && !error && filteredBottles.length > 0 && (
          <div className="staging-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {filteredBottles.map((bottle) => {
              const remainingMl = Number(bottle.remainingMl) || 0;
              const totalMl = Math.max(remainingMl, Number(bottle.totalMl) || 100);
              const fillPct = Math.max(1, Math.min(100, Math.round((remainingMl / totalMl) * 100)));
              const stock = Number(bottle.stock) || 0;
              const isOut = stock <= 0;
              const hasSavings =
                bottle.originalPrice != null && Number(bottle.originalPrice) > Number(bottle.price);
              const savingsPct = hasSavings
                ? Math.round(
                    ((Number(bottle.originalPrice) - Number(bottle.price)) /
                      Number(bottle.originalPrice)) *
                      100
                  )
                : 0;
              const justAdded = addedId === bottle.id;

              const previewDesc =
                bottle.description?.trim() || bottle.catalogProduct?.description?.trim() || "";

              return (
                <article
                  key={bottle.id}
                  onClick={(e) => handleCardClick(e, bottle.id)}
                  className="staging-card group relative flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#141412] transition-colors duration-300 hover:border-[#c6a15b]/45"
                >
                  {/* Image Container */}
                  <div className="relative border-b border-white/[0.06] bg-[#181816]">
                    <ProductImage
                      src={bottle.imageUrl || bottle.image_url}
                      alt={`${bottle.name} (${remainingMl}ml / ${totalMl}ml partial bottle)`}
                      aspectRatio="aspect-[1/0.92]"
                      paddingClassName="p-2.5 sm:p-3"
                      containerClassName="bg-[#181816]"
                      hoverZoom={!isOut}
                      imageClassName={`rounded-xl ${
                        isOut
                          ? "sold-out-image"
                          : "transition-[opacity,filter,transform] duration-300 ease-out opacity-100 group-hover:scale-[1.03]"
                      }`}
                      loading="lazy"
                    >
                      {/* Volume Badge */}
                      <div className="pointer-events-none absolute left-2.5 top-2.5 z-10 inline-flex items-center gap-1 rounded-full border border-[#c6a15b]/40 bg-[#141412]/90 backdrop-blur-sm px-2.5 py-1 text-[10px] font-semibold text-[#f4efe6]">
                        <Droplets size={11} className="text-[#c6a15b]" />
                        <span>
                          {remainingMl}ml / {totalMl}ml left
                        </span>
                      </div>

                      {/* Box / Savings Badge */}
                      <div className="pointer-events-none absolute right-2.5 top-2.5 z-10 flex flex-col items-end gap-1">
                        {bottle.boxIncluded && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-[#141412]/90 backdrop-blur-sm px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-emerald-300">
                            <PackageCheck size={10} />
                            Box
                          </span>
                        )}
                        {hasSavings && savingsPct > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#c6a15b] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#0e0e0c]">
                            <Sparkles size={9} />
                            -{savingsPct}%
                          </span>
                        )}
                      </div>

                      {isOut && (
                        <div className="sold-out-label pointer-events-none flex w-full justify-center px-3">
                          <span className="rounded-lg border border-[#c6a15b]/45 bg-[#171715]/85 px-3 py-1.5 text-center text-[14px] font-semibold uppercase tracking-[2px] text-[#e6d5b2] backdrop-blur-sm">
                            Sold Out
                          </span>
                        </div>
                      )}
                    </ProductImage>
                  </div>

                  {/* Card Body (mirrors ProductCard style) */}
                  <div className="flex flex-1 flex-col p-3.5 sm:p-4">
                    <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#c6a15b]">
                      <span className="truncate">{bottle.brand || "The Decant Bar"}</span>
                      {bottle.category && (
                        <span className="shrink-0 text-[#8e8a82]">{bottle.category}</span>
                      )}
                    </div>

                    <Link
                      to={`/partial-bottles/${bottle.id}`}
                      className="mt-1 block rounded focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#c6a15b]"
                    >
                      <h2 className="font-display text-[17px] sm:text-[18px] leading-snug text-[#f4efe6] line-clamp-1 transition-colors group-hover:text-[#c6a15b]">
                        {bottle.name}
                      </h2>
                    </Link>

                    <p className="mt-0.5 text-[11px] text-[#8e8a82] truncate">
                      {bottle.boxIncluded ? "With Original Box" : "Bottle Only"}
                      {bottle.batchCode ? ` · Batch ${bottle.batchCode}` : ""}
                      {previewDesc ? ` · Click for full notes` : ""}
                    </p>

                    {/* Compact Fill Bar */}
                    <div className="mt-2.5">
                      <div className="flex items-center justify-between text-[10px] text-[#8e8a82] mb-1">
                        <span>Juice Level</span>
                        <span className="text-[#d8c08a] font-medium">{fillPct}% remaining</span>
                      </div>
                      <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#9e7c3e] via-[#c6a15b] to-[#e6c885]"
                          style={{ width: `${fillPct}%` }}
                        />
                      </div>
                    </div>

                    {/* Price + Action */}
                    <div
                      className="mt-auto pt-3.5 flex items-end justify-between gap-2 border-t border-white/[0.08]"
                      data-interactive="true"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div>
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-display text-xl text-[#f4efe6]">
                            {formatInr(bottle.price)}
                          </span>
                          {hasSavings && (
                            <span className="text-[11px] text-[#8e8a82] line-through">
                              {formatInr(bottle.originalPrice)}
                            </span>
                          )}
                        </div>
                        <p
                          className={`text-[10px] font-medium ${
                            isOut
                              ? "text-rose-400"
                              : stock === 1
                              ? "text-[#d8b46d]"
                              : "text-emerald-400/90"
                          }`}
                        >
                          {isOut ? "Sold Out" : stock === 1 ? "Only 1 left" : `${stock} left`}
                        </p>
                      </div>

                      <SquashAddButton
                        onClick={(e) => handleAdd(e, bottle)}
                        disabled={isOut}
                        feedbackActive={justAdded}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                          isOut
                            ? "cursor-not-allowed border border-white/10 bg-white/5 text-[#8e8a82]"
                            : justAdded
                            ? "bg-emerald-500 text-[#0e0e0c]"
                            : "bg-[#c6a15b] text-[#0e0e0c] hover:bg-[#d8b46d]"
                        }`}
                      >
                        {isOut ? (
                          <span>Sold Out</span>
                        ) : justAdded ? (
                          <>
                            <Check size={13} strokeWidth={2.5} />
                            <span>Added</span>
                          </>
                        ) : (
                          <>
                            <ShoppingBag size={13} />
                            <span>Add</span>
                          </>
                        )}
                      </SquashAddButton>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </Container>
    </div>
  );
}
