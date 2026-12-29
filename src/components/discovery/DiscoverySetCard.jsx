import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, Clock, Layers } from "lucide-react";

/**
 * Format selection rule summary cleanly for discovery set badges.
 */
function formatRuleSummary(set) {
  const allowed = Array.isArray(set?.allowed_quantities) ? [...set.allowed_quantities] : [];
  if (allowed.length === 0) return "Custom curation";
  if (set?.selection_type === "fixed" && allowed.length === 1) {
    return `Fixed ${allowed[0]}-piece`;
  }
  if (set?.selection_type === "all") return "Full collection";
  const labels = allowed
    .map((q) => (String(q).toLowerCase() === "all" ? "All" : q))
    .sort((a, b) => {
      if (a === "All") return 1;
      if (b === "All") return -1;
      return Number(a) - Number(b);
    })
    .map(String);
  if (labels.length === 1) return `Pick ${labels[0]}`;
  return `Pick ${labels.slice(0, -1).join(", ")} or ${labels[labels.length - 1]}`;
}

/**
 * Dynamic showcase visual for a discovery set:
 * - Uses uploaded editorial cover banner when present (`set.cover_image`).
 * - Otherwise renders an interactive fanned lineup of real bottles from `set.products`.
 */
function DynamicBottleShowcase({ set, products, reduceMotion }) {
  const previewBottles = products.filter((p) => p?.image_url).slice(0, 5);

  if (set?.cover_image) {
    return (
      <div className="relative h-full w-full overflow-hidden bg-[#151411]">
        <img
          src={set.cover_image}
          alt={set.name}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.05]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#161512] via-[#161512]/15 to-transparent"
        />
      </div>
    );
  }

  if (previewBottles.length === 0) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#151411] text-[#c6a15b]/45">
        <Layers size={42} strokeWidth={1.3} />
      </div>
    );
  }

  // Order slots symmetrically around center: center first (highest z), then pairs left/right
  const slots =
    previewBottles.length >= 5
      ? [
          { item: previewBottles[3], x: "-46%", scale: 0.72, rotate: -10, z: 1, hoverX: "-58%", hoverRotate: -14, opacity: 0.72 },
          { item: previewBottles[1], x: "-25%", scale: 0.86, rotate: -5, z: 2, hoverX: "-32%", hoverRotate: -8, opacity: 0.9 },
          { item: previewBottles[0], x: "0%", scale: 1, rotate: 0, z: 4, hoverX: "0%", hoverRotate: 0, opacity: 1 },
          { item: previewBottles[2], x: "25%", scale: 0.86, rotate: 5, z: 2, hoverX: "32%", hoverRotate: 8, opacity: 0.9 },
          { item: previewBottles[4], x: "46%", scale: 0.72, rotate: 10, z: 1, hoverX: "58%", hoverRotate: 14, opacity: 0.72 },
        ]
      : previewBottles.length >= 3
      ? [
          { item: previewBottles[1], x: "-28%", scale: 0.84, rotate: -6, z: 2, hoverX: "-36%", hoverRotate: -9, opacity: 0.88 },
          { item: previewBottles[0], x: "0%", scale: 1, rotate: 0, z: 4, hoverX: "0%", hoverRotate: 0, opacity: 1 },
          { item: previewBottles[2], x: "28%", scale: 0.84, rotate: 6, z: 2, hoverX: "36%", hoverRotate: 9, opacity: 0.88 },
        ]
      : previewBottles.length === 2
      ? [
          { item: previewBottles[0], x: "-16%", scale: 0.95, rotate: -4, z: 3, hoverX: "-24%", hoverRotate: -7, opacity: 0.96 },
          { item: previewBottles[1], x: "18%", scale: 0.92, rotate: 4, z: 2, hoverX: "26%", hoverRotate: 7, opacity: 0.92 },
        ]
      : [{ item: previewBottles[0], x: "0%", scale: 1, rotate: 0, z: 3, hoverX: "0%", hoverRotate: 0, opacity: 1 }];

  return (
    <div className="relative h-full w-full overflow-hidden bg-[radial-gradient(ellipse_at_center,rgba(198,161,91,0.12)_0%,rgba(22,21,18,0.96)_72%)]">
      {/* Subtle architectural plinth glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-4 left-1/2 h-10 w-3/4 -translate-x-1/2 rounded-full bg-[#c6a15b]/12 blur-xl transition-opacity duration-500 group-hover:opacity-90"
      />
      <div className="relative flex h-full w-full items-center justify-center px-6 pt-8 pb-5">
        {slots.map((slot, idx) => (
          <motion.div
            key={slot.item.id || idx}
            style={{ zIndex: slot.z, opacity: slot.opacity }}
            initial={false}
            animate={{
              x: slot.x,
              scale: slot.scale,
              rotate: slot.rotate,
            }}
            whileHover={
              reduceMotion
                ? undefined
                : {
                    x: slot.hoverX,
                    rotate: slot.hoverRotate,
                    scale: Math.min(1.06, slot.scale + 0.04),
                  }
            }
            transition={{ type: "spring", stiffness: 260, damping: 22 }}
            className="absolute flex h-[74%] w-[46%] items-center justify-center transition-transform duration-500 ease-out group-hover:scale-[1.03]"
          >
            <img
              src={slot.item.image_url}
              alt={`${slot.item.name} decant bottle`}
              loading="lazy"
              className="max-h-full max-w-full object-contain drop-shadow-[0_14px_22px_rgba(0,0,0,0.65)]"
            />
          </motion.div>
        ))}
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#161512] via-transparent to-transparent"
      />
    </div>
  );
}

/**
 * Editorial Discovery Set card shared across Homepage carousel/grid and /discovery-sets.
 */
export default function DiscoverySetCard({ set, compact = false, comingSoon = false }) {
  const reduceMotion = useReducedMotion();
  const products = Array.isArray(set?.products) ? set.products : [];
  const productCount = set?.product_count || products.length;
  const startingPrice = Number(set?.starting_price || 0);
  const previewNames = products.slice(0, compact ? 2 : 3);
  const remainingCount = Math.max(0, products.length - previewNames.length);

  const cardClassName = comingSoon
    ? "staging-card group relative flex h-full flex-col overflow-hidden rounded-2xl border border-[#c6a15b]/35 bg-[#161512] ring-1 ring-inset ring-[#c6a15b]/10 shadow-[0_12px_34px_rgba(0,0,0,0.48)] transition-all duration-300 select-none"
    : "staging-card group relative flex h-full flex-col overflow-hidden rounded-2xl border border-[#c6a15b]/40 bg-[#161512] ring-1 ring-inset ring-[#c6a15b]/15 shadow-[0_12px_34px_rgba(0,0,0,0.5)] transition-all duration-300 hover:-translate-y-1 hover:border-[#c6a15b]/85 hover:ring-[#c6a15b]/35 hover:shadow-[0_20px_48px_rgba(0,0,0,0.65),0_0_24px_rgba(198,161,91,0.18)]";

  const cardInner = (
    <>
      {/* Visual Stage */}
      <div className="relative aspect-[3/2] overflow-hidden border-b border-[#c6a15b]/20">
        <DynamicBottleShowcase set={set} products={products} reduceMotion={reduceMotion || comingSoon} />

        {/* Rule Badge or Coming Soon Badge */}
        {comingSoon ? (
          <div className="absolute top-3 left-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-[#c6a15b]/60 bg-[#0f0e0c]/90 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#e6d19a] shadow-[0_4px_16px_rgba(0,0,0,0.5)] backdrop-blur-md">
            <span className="h-1.5 w-1.5 rounded-full bg-[#c6a15b] animate-pulse" />
            <span>Coming Soon</span>
          </div>
        ) : (
          <div className="absolute top-3 left-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-[#c6a15b]/35 bg-[#0f0e0c]/85 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#d8c08a] backdrop-blur-md">
            <span>{formatRuleSummary(set)}</span>
          </div>
        )}

        {/* Bottle Count Pill */}
        {productCount > 0 && (
          <div className="font-sans absolute top-3 right-3 z-10 rounded-full border border-white/10 bg-[#0f0e0c]/85 px-2.5 py-1 text-[10px] font-medium tracking-[0.12em] text-[#e7dfcf] tabular-nums backdrop-blur-md">
            {productCount} Scents
          </div>
        )}
      </div>

      {/* Content */}
      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <h2
          className={`font-display text-lg sm:text-xl text-[#f4efe6] tracking-tight ${
            comingSoon ? "" : "transition-colors group-hover:text-[#d8c08a]"
          }`}
        >
          {set.name}
        </h2>

        {set.description && (
          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#a8a093]">
            {set.description}
          </p>
        )}

        {/* Included Scents Preview */}
        {previewNames.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {previewNames.map((p) => (
              <span
                key={p.id || p.name}
                className="max-w-[130px] truncate rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-0.5 text-[10px] tracking-wide text-[#cfc6b6]"
              >
                {p.name}
              </span>
            ))}
            {remainingCount > 0 && (
              <span className="font-sans rounded-full border border-[#c6a15b]/25 bg-[#c6a15b]/10 px-2 py-0.5 text-[10px] font-medium text-[#d8c08a] tabular-nums">
                +{remainingCount} more
              </span>
            )}
          </div>
        )}

        {/* Footer Price + Action */}
        <div className="mt-auto flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-2 border-t border-[#c6a15b]/20 pt-3.5">
          <div className="shrink-0 min-w-0">
            {comingSoon ? (
              <p className="whitespace-nowrap text-[9.5px] font-medium uppercase tracking-[0.11em] text-[#a8a093]">
                Launching Soon
              </p>
            ) : startingPrice > 0 ? (
              <div>
                <p className="text-[10px] uppercase tracking-[0.16em] text-[#8d8476]">
                  Starts from
                </p>
                <p className="font-sans text-sm font-semibold text-[#f4efe6] tabular-nums">
                  ₹{startingPrice.toLocaleString("en-IN")}
                </p>
              </div>
            ) : (
              <p className="text-xs text-[#a8a093]">Build your set</p>
            )}
          </div>

          {comingSoon ? (
            <button
              type="button"
              disabled
              aria-disabled="true"
              className="inline-flex h-6.5 max-w-full min-w-0 cursor-not-allowed items-center justify-center gap-1 rounded-full border border-[#c6a15b]/30 bg-[#12110f] px-2.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-[#d8c08a]/90 transition-colors duration-200 hover:border-[#c6a15b]/50 hover:bg-[#191713]"
            >
              <Clock size={10} className="shrink-0 text-[#c6a15b]/90" />
              <span className="whitespace-nowrap">Coming Soon</span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-2xl border border-[#c6a15b]/35 bg-[#c6a15b]/10 px-3.5 py-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#d8c08a] transition-all duration-300 group-hover:border-[#c6a15b] group-hover:bg-[#c6a15b] group-hover:text-[#11110f]">
              Explore Set
              <ArrowRight
                size={12}
                className="transition-transform duration-300 group-hover:translate-x-0.5"
              />
            </span>
          )}
        </div>
      </div>
    </>
  );

  if (comingSoon) {
    return (
      <div aria-disabled="true" className={cardClassName}>
        {cardInner}
      </div>
    );
  }

  return (
    <Link to={`/discovery-sets/${set.slug}`} className={cardClassName}>
      {cardInner}
    </Link>
  );
}
