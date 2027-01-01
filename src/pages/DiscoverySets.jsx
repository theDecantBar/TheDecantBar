import { useEffect, useState } from "react";
import { Layers } from "lucide-react";
import Container from "../components/ui/Container";
import DiscoverySetCard from "../components/discovery/DiscoverySetCard";
import { fetchDiscoverySets, fetchDiscoverySetsStatus } from "../services/discoverySetApi";

export default function DiscoverySets() {
  const [sets, setSets] = useState([]);
  const [comingSoon, setComingSoon] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Discovery Sets — Curated Fragrance Flights | The Decant Bar";
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [data, statusInfo] = await Promise.all([
          fetchDiscoverySets(),
          fetchDiscoverySetsStatus(),
        ]);
        if (active) {
          setSets(Array.isArray(data) ? data : []);
          if (statusInfo) setComingSoon(Boolean(statusInfo.comingSoon));
        }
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
          <div className="inline-flex items-center gap-2 rounded-full border border-[#c6a15b]/40 bg-[#c6a15b]/10 px-3.5 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#e6d19a] mb-3">
            {comingSoon && <span className="h-1.5 w-1.5 rounded-full bg-[#c6a15b] animate-pulse" />}
            <span>{comingSoon ? "Coming Soon · Curated Collections" : "Curated Collections"}</span>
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
          <div className="staging-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 items-stretch">
            {sets.map((set) => (
              <DiscoverySetCard key={set.id} set={set} comingSoon={comingSoon} />
            ))}
          </div>
        )}
      </Container>
    </div>
  );
}
