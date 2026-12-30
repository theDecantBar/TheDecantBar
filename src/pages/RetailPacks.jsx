import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Package } from "lucide-react";
import Container from "../components/ui/Container";
import ProductCard from "../components/products/ProductCard";
import { getRetailPacks } from "../services/api";

const SCROLL_EDGE_TOLERANCE_PX = 2;

export default function RetailPacks() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const trackRef = useRef(null);

  useEffect(() => {
    document.title = "Retail Packs (100ml Full Bottles) — The Decant Bar";
    let active = true;
    async function load() {
      try {
        const data = await getRetailPacks();
        if (active) setProducts(Array.isArray(data) ? data : []);
      } catch (err) {
        if (active) setError(err.message || "Failed to load retail packs.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const updateScrollState = useCallback(() => {
    const track = trackRef.current;
    if (!track) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }

    const maxScrollLeft = track.scrollWidth - track.clientWidth;
    setCanScrollLeft(track.scrollLeft > SCROLL_EDGE_TOLERANCE_PX);
    setCanScrollRight(maxScrollLeft - track.scrollLeft > SCROLL_EDGE_TOLERANCE_PX);
  }, []);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || products.length === 0) {
      return undefined;
    }

    const rafId = window.requestAnimationFrame(updateScrollState);
    window.addEventListener("resize", updateScrollState);

    let resizeObserver;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(updateScrollState);
      resizeObserver.observe(track);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", updateScrollState);
      resizeObserver?.disconnect();
    };
  }, [products, updateScrollState]);

  const scrollByOneCard = (direction) => {
    const track = trackRef.current;
    if (!track) return;

    const firstCard = track.firstElementChild;
    const gapPx = 20; // gap-5 = 1.25rem = 20px
    const step = firstCard
      ? firstCard.getBoundingClientRect().width + gapPx
      : Math.max(track.clientWidth * 0.85, 280);

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    track.scrollBy({
      left: direction * step,
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });
  };

  const arrowBaseClass =
    "z-20 flex shrink-0 items-center justify-center rounded-full border border-[#c6a15b]/55 bg-[#11110f]/90 text-[#f4efe6] shadow-[0_6px_18px_rgba(0,0,0,0.65)] backdrop-blur-md transition-all duration-200 cursor-pointer active:scale-95 hover:border-[#c6a15b] hover:bg-[#c6a15b] hover:text-[#11110f] disabled:cursor-not-allowed disabled:opacity-30 disabled:border-white/15 disabled:bg-[#11110f]/75 disabled:text-[#8e8a82] disabled:hover:border-white/15 disabled:hover:bg-[#11110f]/75 disabled:hover:text-[#8e8a82] disabled:active:scale-100";

  return (
    <div className="min-h-screen bg-[#11110f] text-[#f4efe6] overflow-x-clip">
      <Container className="py-10 sm:py-14 lg:py-16">
        {/* Header */}
        <div className="mb-8 sm:mb-12 text-center max-w-2xl mx-auto">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#c6a15b]/30 bg-[#c6a15b]/10 px-3.5 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#c6a15b] mb-3">
            <span>100ml Full Bottles</span>
          </div>
          <h1 className="font-display text-[clamp(2rem,4.5vw,3.5rem)] leading-[1.08] text-[#f4efe6] tracking-tight">
            Retail Packs
          </h1>
          <p className="mt-2.5 text-sm sm:text-[15px] text-[#8e8a82] leading-relaxed">
            Your favourite fragrances, in their original full-bottle form.
          </p>
        </div>

        {/* Loading State */}
        {loading && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-[360px] rounded-2xl border border-white/10 bg-[#151512] animate-pulse"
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
        {!loading && !error && products.length === 0 && (
          <div className="mx-auto max-w-md rounded-2xl border border-white/10 bg-[#171715] p-10 text-center">
            <Package size={28} className="mx-auto mb-3 text-[#c6a15b]/70" />
            <p className="font-display text-xl text-[#f4efe6]">No retail packs available yet</p>
            <p className="mt-2 text-xs text-[#8e8a82]">
              Check back soon for 100ml full-bottle fragrances.
            </p>
          </div>
        )}

        {/* Arrow-Based Retail Packs Carousel (No Scrollbar) */}
        {!loading && !error && products.length > 0 && (
          <div
            role="region"
            aria-roledescription="carousel"
            aria-label="Retail packs carousel"
            className="relative"
          >
            <button
              type="button"
              onClick={() => scrollByOneCard(-1)}
              disabled={!canScrollLeft}
              aria-label="Previous retail pack"
              className={`${arrowBaseClass} absolute left-1 sm:-left-4 lg:-left-5 top-[34%] sm:top-[38%] -translate-y-1/2 h-9 w-9 sm:h-10 sm:w-10`}
            >
              <ChevronLeft size={18} strokeWidth={2} />
            </button>

            <div
              ref={trackRef}
              onScroll={updateScrollState}
              className="flex gap-5 overflow-x-auto snap-x snap-mandatory scroll-smooth py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden items-stretch"
            >
              {products.map((product) => (
                <div
                  key={product.id}
                  className="w-full sm:w-[calc((100%-20px)/2)] lg:w-[calc((100%-40px)/3)] xl:w-[calc((100%-60px)/4)] shrink-0 snap-start flex flex-col"
                >
                  <div className="flex-1 flex flex-col">
                    <ProductCard product={product} />
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => scrollByOneCard(1)}
              disabled={!canScrollRight}
              aria-label="Next retail pack"
              className={`${arrowBaseClass} absolute right-1 sm:-right-4 lg:-right-5 top-[34%] sm:top-[38%] -translate-y-1/2 h-9 w-9 sm:h-10 sm:w-10`}
            >
              <ChevronRight size={18} strokeWidth={2} />
            </button>
          </div>
        )}
      </Container>
    </div>
  );
}
