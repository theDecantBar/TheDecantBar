import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Heart, ArrowRight, ShoppingBag, Trash2 } from "lucide-react";
import Container from "../components/ui/Container";
import ProductCard from "../components/products/ProductCard";
import { SquashAddButton } from "../components/common/MotionButtons";
import { useWishlist } from "../context/WishlistContext";
import { useCart } from "../context/CartContext";
import { getProducts } from "../services/api";

export default function Wishlist() {
  const { wishlistItems, wishlistCount, clearWishlist } = useWishlist();
  const { addToCart } = useCart();
  const [liveCatalog, setLiveCatalog] = useState([]);
  const [movedAll, setMovedAll] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = "Wishlist | The Decant Bar";
  }, []);

  useEffect(() => {
    if (wishlistItems.length === 0) return;
    let active = true;
    getProducts({ maxAgeMs: 15_000 })
      .then((data) => {
        if (active && Array.isArray(data)) {
          setLiveCatalog(data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [wishlistItems.length]);

  const resolvedProducts = wishlistItems.map((saved) => {
    const fresh = liveCatalog.find((p) => String(p.id) === String(saved.id));
    return fresh || saved;
  });

  const handleAddAllToBag = () => {
    let addedAny = false;
    resolvedProducts.forEach((product) => {
      const availableVariant =
        product.variants?.find((v) => Number(v.stock ?? 0) > 0) || null;
      if (availableVariant) {
        const ok = addToCart(product, availableVariant, 1);
        if (ok) addedAny = true;
      }
    });
    if (addedAny) {
      setMovedAll(true);
      setTimeout(() => setMovedAll(false), 1800);
    }
  };

  if (wishlistItems.length === 0) {
    return (
      <Container className="py-24 sm:py-32">
        <div className="mx-auto max-w-lg text-center">
          <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full border border-[#c6a15b]/30 bg-[#171715] shadow-[0_0_24px_rgba(198,161,91,0.12)]">
            <Heart size={30} strokeWidth={1.3} className="text-[#c6a15b]" />
          </div>

          <p className="text-xs uppercase tracking-[0.25em] text-[#c6a15b]">
            Saved Collection
          </p>

          <h1 className="mt-3 font-display text-4xl text-[#f4efe6] sm:text-5xl">
            Your Wishlist is Empty
          </h1>

          <p className="mt-4 text-sm text-[#8e8a82]">
            Tap the heart icon on any fragrance card or product page to save your favorite scents for later.
          </p>

          <div className="mt-8">
            <Link
              to="/products"
              className="rounded-2xl inline-flex items-center gap-3 border border-[#c6a15b] bg-[#c6a15b] px-8 py-3.5 text-xs font-semibold uppercase tracking-[0.2em] text-[#11110f] transition hover:bg-[#d8c08a]"
            >
              <span>Explore Fragrances</span>
              <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      </Container>
    );
  }

  return (
    <Container className="py-12 sm:py-20">
      <div className="mb-10 flex flex-col justify-between gap-5 border-b border-white/10 pb-8 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs uppercase tracking-[0.25em] text-[#c6a15b]">
            Curated Favorites
          </p>
          <h1 className="mt-2 font-display text-4xl text-[#f4efe6] sm:text-5xl">
            Your Wishlist ({wishlistCount})
          </h1>
          <p className="mt-2 text-xs sm:text-sm text-[#8e8a82]">
            Hover over any fragrance to spotlight details, choose your decant size, or add straight to your bag.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <SquashAddButton
            onClick={handleAddAllToBag}
            feedbackActive={movedAll}
            className={`inline-flex items-center gap-2 rounded-2xl border px-5 py-3 text-xs font-semibold uppercase tracking-[0.16em] transition-colors cursor-pointer ${
              movedAll
                ? "border-[#f5dfb0] bg-[#d8c08a] text-[#11110f]"
                : "border-[#c6a15b] bg-[#c6a15b] text-[#11110f] hover:bg-[#d8c08a]"
            }`}
          >
            <ShoppingBag size={14} />
            <span>{movedAll ? "Added Available to Bag ✓" : "Add All Available"}</span>
          </SquashAddButton>

          <button
            type="button"
            onClick={clearWishlist}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-white/15 bg-[#171715] px-4 py-3 text-xs uppercase tracking-wider text-[#8e8a82] hover:border-[#c6a15b]/50 hover:text-[#f4efe6] transition cursor-pointer"
          >
            <Trash2 size={13} />
            <span>Clear</span>
          </button>
        </div>
      </div>

      <div className="staging-grid grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {resolvedProducts.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </div>
    </Container>
  );
}
