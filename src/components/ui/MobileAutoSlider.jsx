import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useReducedMotion } from "motion/react";

/**
 * Reusable mobile horizontal carousel with automatic sliding, touch/swipe snap,
 * left/right side arrow controls, and slide indicator dots.
 */
export default function MobileAutoSlider({
  items,
  getKey,
  renderItem,
  ariaLabel = "Featured carousel",
  intervalMs = 4500,
  arrowTopClass = "top-1/2 -translate-y-1/2",
}) {
  const shouldReduceMotion = useReducedMotion();
  const wrapperRef = useRef(null);
  const trackRef = useRef(null);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isVisible, setIsVisible] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [manualTick, setManualTick] = useState(0);

  const count = Array.isArray(items) ? items.length : 0;

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setIsVisible(true);
      return undefined;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsVisible(Boolean(entry?.isIntersecting));
      },
      { threshold: 0.25 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const goToSlide = (targetIdx, isUserAction = false) => {
    const track = trackRef.current;
    if (!track || count === 0) return;

    const wrapped = ((targetIdx % count) + count) % count;
    const child = track.children[wrapped];
    if (child) {
      track.scrollTo({
        left: child.offsetLeft - track.offsetLeft,
        behavior: shouldReduceMotion ? "auto" : "smooth",
      });
    }
    setActiveIndex(wrapped);
    if (isUserAction) {
      setManualTick((prev) => prev + 1);
    }
  };

  useEffect(() => {
    if (shouldReduceMotion || !isVisible || isPaused || count <= 1) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      setActiveIndex((prev) => {
        const next = (prev + 1) % count;
        const track = trackRef.current;
        const child = track?.children?.[next];
        if (track && child && track.clientWidth > 0) {
          track.scrollTo({
            left: child.offsetLeft - track.offsetLeft,
            behavior: "smooth",
          });
        }
        return next;
      });
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [shouldReduceMotion, isVisible, isPaused, count, intervalMs, manualTick]);

  const handleTrackScroll = () => {
    const track = trackRef.current;
    if (!track || count <= 1) return;
    const width = track.clientWidth;
    if (width <= 0) return;
    const idx = Math.round(track.scrollLeft / width);
    const clamped = Math.max(0, Math.min(count - 1, idx));
    if (clamped !== activeIndex) {
      setActiveIndex(clamped);
    }
  };

  if (count === 0) return null;

  return (
    <div
      ref={wrapperRef}
      role="region"
      aria-roledescription="carousel"
      aria-label={ariaLabel}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={() => setIsPaused(true)}
      onTouchEnd={() => setIsPaused(false)}
      onTouchCancel={() => setIsPaused(false)}
      className="relative"
    >
      <div className="relative">
        <div
          ref={trackRef}
          onScroll={handleTrackScroll}
          className="flex w-full overflow-x-auto snap-x snap-mandatory scroll-smooth py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {items.map((item, idx) => (
            <div
              key={getKey ? getKey(item, idx) : idx}
              className="w-full shrink-0 snap-center px-0.5"
            >
              {renderItem(item, idx)}
            </div>
          ))}
        </div>

        {/* Left / Right Side Overlay Arrows */}
        {count > 1 && (
          <>
            <button
              type="button"
              onClick={() => goToSlide(activeIndex - 1, true)}
              aria-label="Previous slide"
              className={`absolute left-2.5 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-[#c6a15b]/55 bg-[#11110f]/85 text-[#f4efe6] shadow-[0_6px_18px_rgba(0,0,0,0.65)] backdrop-blur-md transition active:scale-95 hover:border-[#c6a15b] hover:bg-[#c6a15b] hover:text-[#11110f] ${arrowTopClass}`}
            >
              <ChevronLeft size={17} strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={() => goToSlide(activeIndex + 1, true)}
              aria-label="Next slide"
              className={`absolute right-2.5 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-[#c6a15b]/55 bg-[#11110f]/85 text-[#f4efe6] shadow-[0_6px_18px_rgba(0,0,0,0.65)] backdrop-blur-md transition active:scale-95 hover:border-[#c6a15b] hover:bg-[#c6a15b] hover:text-[#11110f] ${arrowTopClass}`}
            >
              <ChevronRight size={17} strokeWidth={2} />
            </button>
          </>
        )}
      </div>

      {/* Dot Indicators */}
      {count > 1 && (
        <div className="mt-4 flex items-center justify-center gap-2">
          {items.map((item, idx) => (
            <button
              key={getKey ? getKey(item, idx) : idx}
              type="button"
              onClick={() => goToSlide(idx, true)}
              aria-label={`Go to slide ${idx + 1} of ${count}`}
              aria-current={activeIndex === idx ? "true" : undefined}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                activeIndex === idx
                  ? "w-6 bg-[#c6a15b]"
                  : "w-1.5 bg-white/25 hover:bg-white/45"
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
