import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Layers, ArrowRight } from "lucide-react";
import Container from "../components/ui/Container";
import { fetchDiscoverySets } from "../services/discoverySetApi";

function formatRuleSummary(set) {
  const allowed = Array.isArray(set.allowed_quantities) ? set.allowed_quantities : [];
  if (allowed.length === 0) return "Custom curation";
  if (set.selection_type === "fixed" && allowed.length === 1) {
    return `Fixed ${allowed[0]}-piece`;
  }
  if (set.selection_type === "all") return "Full collection";
  const labels = allowed.map((q) => (String(q).toLowerCase() === "all" ? "All" : String(q)));
  if (labels.length === 1) return `Pick ${labels[0]}`;
  return `Pick ${labels.slice(0, -1).join(", ")} or ${labels[labels.length - 1]}`;
}

export default function DiscoverySets() {
  const [sets, setSets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await fetchDiscoverySets();
        if (active) setSets(Array.isArray(data) ? data : []);
      } catch (err) {
        if (active) setError(err.message || "Failed to load discovery sets.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#11110f] text-[#f4efe6] overflow-x-clip">
      <Container className="py-10 sm:py-12 lg:py-14">
        {/* Header */}
        <div className="mb-8 sm:mb-10 text-center max-w-2xl mx-auto">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#c6a15b]/30 bg-[#c6a15b]/10 px-3.5 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#c6a15b] mb-3">
            <span>Curated Collections</span>
          </div>
          <h1 className="font-display text-[clamp(2rem,4.5vw,3.5rem)] leading-[1.08] text-[#f4efe6] tracking-tight">
            Discovery Sets
          </h1>
          <p className="mt-2.5 text-sm sm:text-[15px] text-[#8e8a82] leading-relaxed">
            Explore themed fragrance flights curated by house, season, and signature accords. Preview every bottle inside each set or build your own selection.
          </p>
        </div>

        {/* Loading State */}
        {loading && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="rounded-2xl border border-white/10 bg-[#151512] aspect-[4/4.4] animate-pulse"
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
        {!loading && !error && sets.length === 0 && (
          <div className="mx-auto max-w-md rounded-2xl border border-white/10 bg-[#171715] p-10 text-center">
            <Layers size={28} className="mx-auto mb-3 text-[#c6a15b]/70" />
            <p className="font-display text-xl text-[#f4efe6]">No discovery sets available yet</p>
            <p className="mt-2 text-xs text-[#8e8a82]">
              Check back soon for newly curated fragrance flights.
            </p>
          </div>
        )}

        {/* Discovery Sets Grid */}
        {!loading && !error && sets.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5 items-stretch">
            {sets.map((set) => {
              const previewImage =
                set.cover_image || set.products?.[0]?.image_url || null;
              const productCount = Number(set.product_count ?? set.products?.length ?? 0);
              const startingPrice = set.starting_price ? Number(set.starting_price) : null;

              return (
                <Link
                  key={set.id}
                  to={`/discovery-sets/${set.slug}`}
                  className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#151512] transition-all duration-300 ease-out hover:-translate-y-1 hover:border-[#c6a15b]/55 hover:shadow-[0_14px_32px_rgba(0,0,0,0.6),0_0_18px_rgba(198,161,91,0.12)]"
                >
                  {/* Compact Cover Image Frame */}
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-gradient-to-b from-[#1a1a16] to-[#141411]">
                    {previewImage ? (
                      <img
                        src={previewImage}
                        alt={set.name}
                        className="h-full w-full object-contain p-3 transition-transform duration-500 ease-out group-hover:scale-105"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-[#c6a15b]/45">
                        <Layers size={30} strokeWidth={1.2} />
                        <span className="text-[10px] uppercase tracking-[0.2em]">
                          {set.name}
                        </span>
                      </div>
                    )}

                    {/* Refined Selection Badge */}
                    <div className="absolute left-2.5 top-2.5 rounded-full border border-[#c6a15b]/35 bg-[#11110f]/90 px-2.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-[#d8c08a] backdrop-blur-sm">
                      {formatRuleSummary(set)}
                    </div>
                  </div>

                  {/* Card Info */}
                  <div className="flex flex-1 flex-col p-4">
                    <h2 className="font-display text-[clamp(1.05rem,1.4vw,1.2rem)] leading-snug text-[#f4efe6] group-hover:text-[#c6a15b] transition-colors line-clamp-1">
                      {set.name}
                    </h2>

                    {set.description ? (
                      <p className="mt-1.5 text-xs text-[#9a958b] line-clamp-2 leading-relaxed">
                        {set.description}
                      </p>
                    ) : (
                      <div className="mt-1.5 h-8" aria-hidden="true" />
                    )}

                    {/* Footer pinned to bottom for uniform alignment */}
                    <div className="mt-auto pt-3">
                      <div className="flex items-center justify-between text-[11px] text-[#c5c1b9] pb-2.5 border-b border-white/10">
                        <span>
                          {productCount} {productCount === 1 ? "perfume" : "perfumes"}
                        </span>
                        {startingPrice ? (
                          <span className="font-semibold text-[#c6a15b]">
                            From ₹{startingPrice.toLocaleString("en-IN")}
                          </span>
                        ) : (
                          <span className="text-[#8e8a82] italic">Preview set</span>
                        )}
                      </div>

                      <span className="mt-3 inline-flex w-full min-h-[38px] items-center justify-center gap-2 rounded-xl border border-[#c6a15b]/40 bg-[#c6a15b]/10 px-3.5 py-2 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#d8c08a] transition-colors duration-200 group-hover:border-[#c6a15b] group-hover:bg-[#c6a15b] group-hover:text-[#11110f]">
                        <span>View Set</span>
                        <ArrowRight size={13} className="transition-transform duration-200 group-hover:translate-x-0.5" />
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </Container>
    </div>
  );
}
