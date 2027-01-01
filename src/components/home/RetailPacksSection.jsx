import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import Container from "../ui/Container";
import ProductCard from "../products/ProductCard";
import { getRetailPacks } from "../../services/api";

const SCROLL_EDGE_TOLERANCE_PX = 2;

export default function RetailPacksSection() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const trackRef = useRef(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await getRetailPacks();
        if (active && Array.isArray(data)) {
          setProducts(data);
        }
      } catch (err) {
        console.error("Failed to load retail packs for home:", err);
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
      setCanScrollLeft(false);
      setCanScrollRight(false);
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

  if (loading) {
    return (
      <section className="bg-[#11110f] py-12 sm:py-20 border-b border-white/10">
        <Container>
          <div className="mb-7 sm:mb-11">
            <div className="h-3 w-36 rounded bg-white/10 animate-pulse mb-3" />
            <div className="h-9 w-56 rounded bg-white/10 animate-pulse" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-[360px] rounded-2xl border border-white/[0.08] bg-[#161512] animate-pulse"
              />
            ))}
          </div>
        </Container>
      </section>
    );
  }

  if (products.length === 0) return null;

  const arrowBaseClass =
    "z-20 flex shrink-0 items-center justify-center rounded-full border border-[#c6a15b]/55 bg-[#11110f]/90 text-[#f4efe6] shadow-[0_6px_18px_rgba(0,0,0,0.65)] backdrop-blur-md transition-all duration-200 cursor-pointer active:scale-95 hover:border-[#c6a15b] hover:bg-[#c6a15b] hover:text-[#11110f] disabled:cursor-not-allowed disabled:opacity-30 disabled:border-white/15 disabled:bg-[#11110f]/75 disabled:text-[#8e8a82] disabled:hover:border-white/15 disabled:hover:bg-[#11110f]/75 disabled:hover:text-[#8e8a82] disabled:active:scale-100";

  return (
    <section
      aria-labelledby="home-retail-packs-heading"
      className="bg-[#11110f] py-12 sm:py-20 border-b border-white/10"
    >
      <Container>
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between mb-7 sm:mb-11 gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-[#c6a15b] font-medium mb-2.5">
              100ml Full Bottles
            </p>
            <h2
              id="home-retail-packs-heading"
              className="font-display text-3xl sm:text-5xl text-[#f4efe6]"
            >
              Retail Packs
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-[#8e8a82] max-w-xl">
              Your favourite fragrances, in their original full-bottle form.
            </p>
          </div>

          <Link
            to="/retail-packs"
            className="hidden sm:inline-flex shrink-0 items-center gap-2 rounded-2xl border border-[#c6a15b]/35 bg-[#c6a15b]/10 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#d8c08a] transition-all duration-300 hover:border-[#c6a15b] hover:bg-[#c6a15b] hover:text-[#11110f]"
          >
            <span>View All Retail Packs</span>
            <ArrowRight size={14} />
          </Link>
        </div>

        {/* Carousel Wrapper with Side Arrows */}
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
            className={`${arrowBaseClass} absolute -left-2 sm:-left-4 lg:-left-5 top-[34%] sm:top-[38%] -translate-y-1/2 h-9 w-9 sm:h-10 sm:w-10`}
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
                className="w-full sm:w-[calc((100%-20px)/2)] lg:w-[calc((100%-60px)/4)] shrink-0 snap-start flex flex-col"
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
            className={`${arrowBaseClass} absolute -right-2 sm:-right-4 lg:-right-5 top-[34%] sm:top-[38%] -translate-y-1/2 h-9 w-9 sm:h-10 sm:w-10`}
          >
            <ChevronRight size={18} strokeWidth={2} />
          </button>
        </div>

        {/* Bottom CTA Button */}
        <div className="mt-8 sm:mt-10 text-center">
          <Link
            to="/retail-packs"
            className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-2xl border border-[#c6a15b]/45 bg-[#c6a15b]/10 px-6 py-3 text-xs font-semibold uppercase tracking-[0.18em] text-[#d8c08a] transition hover:border-[#c6a15b] hover:bg-[#c6a15b] hover:text-[#11110f]"
          >
            <span>View All Retail Packs</span>
            <ArrowRight size={14} />
          </Link>
        </div>
      </Container>
    </section>
  );
}
