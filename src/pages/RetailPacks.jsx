import { useEffect, useState } from "react";
import { Package } from "lucide-react";
import Container from "../components/ui/Container";
import ProductCard from "../components/products/ProductCard";
import { getRetailPacks } from "../services/api";

export default function RetailPacks() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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

        {/* Retail Packs Grid */}
        {!loading && !error && products.length > 0 && (
          <div className="staging-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 items-stretch">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </Container>
    </div>
  );
}
