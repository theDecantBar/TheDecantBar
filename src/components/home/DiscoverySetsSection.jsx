import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import Container from "../ui/Container";
import MobileAutoSlider from "../ui/MobileAutoSlider";
import DiscoverySetCard from "../discovery/DiscoverySetCard";
import { fetchDiscoverySets, fetchDiscoverySetsStatus } from "../../services/discoverySetApi";

export default function DiscoverySetsSection() {
  const [sets, setSets] = useState([]);
  const [comingSoon, setComingSoon] = useState(true);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [data, statusInfo] = await Promise.all([
          fetchDiscoverySets(),
          fetchDiscoverySetsStatus(),
        ]);
        if (active && Array.isArray(data)) {
          setSets(data);
        }
        if (active && statusInfo) {
          setComingSoon(Boolean(statusInfo.comingSoon));
        }
      } catch (err) {
        console.error("Failed to load discovery sets for home:", err);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <section className="bg-[#11110f] py-12 sm:py-20 border-b border-white/10">
        <Container>
          <div className="mb-7 sm:mb-11">
            <div className="h-3 w-40 rounded bg-white/10 animate-pulse mb-3" />
            <div className="h-9 w-64 rounded bg-white/10 animate-pulse" />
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

  if (sets.length === 0) return null;

  const desktopSets = sets.slice(0, 4);

  return (
    <section
      aria-labelledby="home-discovery-sets-heading"
      className="bg-[#11110f] py-12 sm:py-20 border-b border-white/10"
    >
      <Container>
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between mb-7 sm:mb-11 gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-[#c6a15b] font-medium mb-2.5">
              Curated Fragrance Flights
            </p>
            <h2
              id="home-discovery-sets-heading"
              className="font-display text-3xl sm:text-5xl text-[#f4efe6] flex flex-wrap items-center gap-3"
            >
              <span>Discovery Sets</span>
              {comingSoon && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#c6a15b]/50 bg-[#c6a15b]/10 px-3 py-1 font-sans text-[10px] font-semibold uppercase tracking-[0.2em] text-[#e6d19a]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#c6a15b] animate-pulse" />
                  Coming Soon
                </span>
              )}
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-[#8e8a82] max-w-xl">
              Explore 3 to 8 authentic decants curated together—ideal for comparing houses on skin before buying a full bottle.
            </p>
          </div>

          <Link
            to="/discovery-sets"
            className="hidden sm:inline-flex shrink-0 items-center gap-2 rounded-2xl border border-[#c6a15b]/35 bg-[#c6a15b]/10 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#d8c08a] transition-all duration-300 hover:border-[#c6a15b] hover:bg-[#c6a15b] hover:text-[#11110f]"
          >
            <span>Explore All Sets</span>
            <ArrowRight size={14} />
          </Link>
        </div>

        {/* Mobile Auto-Slider with Side Arrows */}
        <div className="md:hidden">
          <MobileAutoSlider
            items={sets}
            getKey={(set) => set.id || set.slug}
            ariaLabel="Discovery sets carousel"
            intervalMs={4600}
            arrowTopClass="top-[32%] -translate-y-1/2"
            renderItem={(set) => <DiscoverySetCard set={set} compact comingSoon={comingSoon} />}
          />

          <div className="mt-5">
            <Link
              to="/discovery-sets"
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#c6a15b]/45 bg-[#c6a15b]/10 px-5 py-3 text-xs font-semibold uppercase tracking-[0.18em] text-[#d8c08a] transition hover:border-[#c6a15b] hover:bg-[#c6a15b] hover:text-[#11110f]"
            >
              <span>View All Discovery Sets</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        </div>

        {/* Desktop Staging Grid */}
        <div className="hidden md:grid md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 staging-grid items-stretch">
          {desktopSets.map((set) => (
            <DiscoverySetCard key={set.id} set={set} comingSoon={comingSoon} />
          ))}
        </div>

        {sets.length > 4 && (
          <div className="hidden md:flex justify-center mt-8">
            <Link
              to="/discovery-sets"
              className="inline-flex items-center gap-2 rounded-2xl border border-white/15 bg-white/[0.03] px-6 py-3 text-xs font-semibold uppercase tracking-[0.18em] text-[#e7dfcf] transition hover:border-[#c6a15b]/60 hover:text-[#d8c08a]"
            >
              <span className="font-sans tabular-nums">View All {sets.length} Discovery Sets</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        )}
      </Container>
    </section>
  );
}
