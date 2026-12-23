
import { useState, useEffect } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import {
  ShoppingBag,
  Check,
  Plus,
  Minus,
  ArrowLeft,
  ShieldCheck,
  Droplets,
  Crown,
  Snowflake,
  Sun,
  Leaf,
  Flame,
  Wind,
  ArrowRight,
  Bell,
  XCircle,
  Send,
} from "lucide-react";
import Container from "../components/ui/Container";
import { useCart } from "../context/CartContext";
import { useWishlist } from "../context/WishlistContext";
import { SquashAddButton, WishlistButton } from "../components/common/MotionButtons";
import { getPerfumeProfile } from "../data/perfumeNotes";
import MainAccords from "../components/product/MainAccords";
import WhenToWear from "../components/product/WhenToWear";
import PerfumePyramid from "../components/product/PerfumePyramid";
import { formatVariantLabel, normalizeVariantType } from "../utils/variantUtils";
import ProductImage from "../components/common/ProductImage";
import ProductReviews from "../components/product/ProductReviews";

const SPRAY_ESTIMATES = {
  2: "~30 sprays · ~7–10 days of wear",
  5: "~75 sprays · ~20–25 days of wear",
  10: "~150 sprays · 1+ month of daily wear",
  20: "~300 sprays · 2–3 months of wear",
  50: "~750 sprays · 6+ months signature supply",
};

/**
 * Condenses fragrance descriptions to 1–2 brief sentences
 * while preserving key notes, scent character, and season.
 */
function getShortDescription(rawDesc, profile, product) {
  if (!rawDesc || !rawDesc.trim()) {
    const top = profile?.topNotes?.slice(0, 2).join(" and ");
    const heart = (profile?.middleNotes || profile?.heartNotes)?.slice(0, 2).join(" and ");
    const base = profile?.baseNotes?.slice(0, 2).join(" and ");
    if (top && base) {
      return `An expressive ${product?.category || "luxury"} fragrance opening with ${top}${heart ? `, evolving through ${heart}` : ""}, and settling into ${base}.`;
    }
    if (profile?.vibe) {
      return `${product?.name || "This fragrance"} features ${profile.vibe.toLowerCase()}, crafted for ${product?.weather || "all-season"} wear.`;
    }
    return `A refined ${product?.category || "signature"} ${product?.type || "Eau de Parfum"} decant crafted for memorable ${product?.weather || "all-season"} wear.`;
  }

  const trimmed = rawDesc.trim();
  const words = trimmed.split(/\s+/);

  if (words.length <= 32) {
    return trimmed;
  }

  if (/Opens with vibrant top notes of/i.test(trimmed)) {
    const parts = trimmed.split(/(?<=[.!?])\s+/);
    let firstSentence = parts[0] || "";

    firstSentence = firstSentence
      .replace(/EXTRAIT DE PARFUM/gi, "Extrait de Parfum")
      .replace(/\bEDP\b/g, "Eau de Parfum")
      .replace(/\bEDT\b/g, "Eau de Toilette");

    const topNote = profile?.topNotes?.[0] || "";
    const heartNote =
      profile?.middleNotes?.[0] || profile?.heartNotes?.[0] || "";
    const baseNote = profile?.baseNotes?.[0] || "";

    if (topNote && baseNote) {
      const secondSentence = `Opens with ${topNote}${heartNote ? ` and ${heartNote}` : ""}, resting on an authentic ${baseNote} base.`;
      const combined = `${firstSentence} ${secondSentence}`;

      if (combined.split(/\s+/).length <= 32) {
        return combined;
      }
    }

    return firstSentence;
  }

  const sentences = trimmed.split(/(?<=[.!?])\s+/);

  if (sentences.length >= 2) {
    const two = `${sentences[0]} ${sentences[1]}`.trim();

    if (two.split(/\s+/).length <= 32) {
      return two;
    }

    if (sentences[0].split(/\s+/).length <= 32) {
      return sentences[0];
    }
  }

  return words.slice(0, 28).join(" ") + "...";
}

export default function ProductDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addToCart, showToast } = useCart();
  const { isWishlisted, toggleWishlist } = useWishlist();

  const [product, setProduct] = useState(null);
  const [selectedVariant, setSelectedVariant] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Notify Me When In Stock State
  const [notifyModalOpen, setNotifyModalOpen] = useState(false);
  const [notifyContact, setNotifyContact] = useState("");
  const [notifyLoading, setNotifyLoading] = useState(false);
  const [notifySubmitted, setNotifySubmitted] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function fetchProduct() {
      setLoading(true);
      setError("");

      try {
        const response = await fetch(`/api/products/${id}`, {
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error("Fragrance not found");
        }

        const data = await response.json();
        setProduct(data);

        const activeList = (data.variants || []).filter((v) => v.active !== false);
        if (activeList.length > 0) {
          const firstInStock = activeList.find((v) => Number(v.stock ?? 0) > 0) || activeList[0];
          setSelectedVariant(firstInStock);
          if (
            new URLSearchParams(window.location.search).get("notify") === "1" &&
            activeList.every((v) => Number(v.stock ?? 0) <= 0)
          ) {
            setNotifySubmitted(false);
            setNotifyModalOpen(true);
          }
        }
      } catch (err) {
        if (err.name !== "AbortError") {
          console.error("Error fetching product detail:", err);
          setError("Could not load fragrance details. Please try again.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    fetchProduct();

    return () => controller.abort();
  }, [id]);

  const handleAddToCart = () => {
    if (!product || !selectedVariant || Number(selectedVariant.stock ?? 0) <= 0) return;

    addToCart(product, selectedVariant, quantity);
    setAdded(true);
    setTimeout(() => setAdded(false), 1800);
  };

  const handleBuyNow = () => {
    if (!product || !selectedVariant || Number(selectedVariant.stock ?? 0) <= 0) return;

    addToCart(product, selectedVariant, quantity);
    navigate("/checkout");
  };

  const handleNotifySubmit = async (e) => {
    e.preventDefault();

    if (!notifyContact.trim() || !product) return;

    setNotifyLoading(true);

    try {
      const response = await fetch("/api/products/notify-restock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: product.id,
          variantId: selectedVariant?.id,
          contactInfo: notifyContact.trim(),
        }),
      });

      const resData = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(resData.message || "Failed to register notification request");
      }

      if (resData.alreadySubscribed) {
        showToast(resData.message, "info");
      }
      setNotifySubmitted(true);
      setNotifyContact("");
    } catch (err) {
      console.error("Notify error:", err);
      showToast("Could not register notification request. Please try again.", "error");
    } finally {
      setNotifyLoading(false);
    }
  };

  // Luxury Skeleton Loading State (prevents pitch-black blank screen)
  if (loading) {
    return (
      <Container className="py-6 sm:py-10 animate-pulse">
        {/* Breadcrumb Skeleton */}
        <div className="mb-5 flex items-center gap-2">
          <div className="h-3 w-12 rounded bg-white/10" />
          <span className="text-white/20">/</span>
          <div className="h-3 w-16 rounded bg-white/10" />
          <span className="text-white/20">/</span>
          <div className="h-3 w-28 rounded bg-white/10" />
        </div>

        {/* Main Showcase Skeleton */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[420px_1fr] lg:gap-10">
          {/* Left Column Image Skeleton */}
          <div className="w-full">
            <div className="aspect-[4/5] w-full max-w-[400px] sm:max-w-[420px] rounded-lg border border-white/10 bg-[#171715] flex items-center justify-center">
              <div className="h-10 w-10 rounded-full border-2 border-[#c6a15b]/40 border-t-[#c6a15b] animate-spin" />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 max-w-[400px]">
              <div className="h-11 rounded-2xl border border-white/5 bg-[#171715]" />
              <div className="h-11 rounded-2xl border border-white/5 bg-[#171715]" />
            </div>
          </div>

          {/* Right Column Information Skeleton */}
          <div className="flex flex-col space-y-4">
            <div className="h-4 w-32 rounded bg-[#c6a15b]/20" />
            <div className="h-8 w-3/4 rounded bg-white/10 sm:h-10" />
            <div className="h-14 w-full rounded border-l-2 border-[#c6a15b]/40 bg-white/5" />

            {/* Price & Sizing Cards Skeleton */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 mt-2">
              <div className="rounded-2xl border border-white/10 bg-[#151512] p-5 space-y-4">
                <div className="h-6 w-24 rounded bg-white/10" />
                <div className="grid grid-cols-3 gap-2">
                  <div className="h-12 rounded-xl bg-white/5" />
                  <div className="h-12 rounded-xl bg-white/5" />
                  <div className="h-12 rounded-xl bg-white/5" />
                </div>
                <div className="h-10 w-full rounded-2xl bg-[#c6a15b]/20" />
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#151512] p-5 space-y-3">
                <div className="h-5 w-36 rounded bg-white/10" />
                <div className="grid grid-cols-2 gap-2">
                  <div className="h-10 rounded-xl bg-white/5" />
                  <div className="h-10 rounded-xl bg-white/5" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </Container>
    );
  }

  if (error || !product) {
    return (
      <Container className="py-24">
        <div className="mx-auto max-w-md py-12 text-center">
          <p className="mb-6 text-sm text-[#d49a6a]">
            {error || "Fragrance not found"}
          </p>

          <Link
            to="/products"
            className="rounded-2xl inline-flex items-center gap-2 border border-[#c6a15b] bg-[#c6a15b] px-6 py-3 text-xs font-semibold uppercase tracking-wider text-[#11110f] transition hover:bg-[#d8c08a]"
          >
            <ArrowLeft size={14} />
            Back to Collection
          </Link>
        </div>
      </Container>
    );
  }

  const activeVariants = (product.variants || []).filter((v) => v.active !== false);
  const allSoldOut =
    activeVariants.length > 0
      ? activeVariants.every((v) => Number(v.stock ?? 0) <= 0)
      : true;

  const isSoldOut = selectedVariant
    ? Number(selectedVariant.stock ?? 0) <= 0
    : true;

  const currentPrice = selectedVariant
    ? Number(selectedVariant.price)
    : 0;

  const genderLabel =
    product.gender === "M/W"
      ? "Unisex"
      : product.gender === "M"
      ? "Men"
      : product.gender === "W"
      ? "Women"
      : product.gender || "Fragrance";

  const defaultProfile = getPerfumeProfile(
    product.name,
    product.category,
    product.weather,
    product.type,
    product.gender
  );
  // This product's DB row contains a stale EDP pyramid. Keep the verified
  // Extrait pyramid authoritative on the detail page until that row is updated.
  const useVerifiedBaccaratNotes = /baccarat\s+rouge\s+540/i.test(product.name || "");
  const useVerifiedHawasVerdeData = /hawas\s+verde/i.test(product.name || "");
  const useVerifiedAfnan9PmNightOutData = /9\s*pm\s*night\s*out/i.test(product.name || "");

  const parseJsonField = (val, fallback) => {
    if (!val) return fallback;
    if (typeof val === "object") return val;

    try {
      return JSON.parse(val);
    } catch {
      return fallback;
    }
  };

  const dbAccords = parseJsonField(product.accords, null);
  const dbWhenToWear = parseJsonField(product.when_to_wear, null);

  const profile = {
    ...defaultProfile,

    topNotes:
      !useVerifiedBaccaratNotes && !useVerifiedHawasVerdeData && !useVerifiedAfnan9PmNightOutData && Array.isArray(product.top_notes) && product.top_notes.length > 0
        ? product.top_notes
        : defaultProfile.topNotes,

    middleNotes:
      !useVerifiedBaccaratNotes && !useVerifiedHawasVerdeData && !useVerifiedAfnan9PmNightOutData && Array.isArray(product.middle_notes) && product.middle_notes.length > 0
        ? product.middle_notes
        : defaultProfile.middleNotes,

    baseNotes:
      !useVerifiedBaccaratNotes && !useVerifiedHawasVerdeData && !useVerifiedAfnan9PmNightOutData && Array.isArray(product.base_notes) && product.base_notes.length > 0
        ? product.base_notes
        : defaultProfile.baseNotes,

    accords:
      !useVerifiedHawasVerdeData && !useVerifiedAfnan9PmNightOutData && Array.isArray(dbAccords) && dbAccords.length > 0
        ? dbAccords
        : defaultProfile.accords,

    vibe:
      product.vibe && product.vibe.trim()
        ? product.vibe.trim()
        : defaultProfile.vibe,

    longevity:
      product.longevity && product.longevity.trim()
        ? product.longevity.trim()
        : defaultProfile.longevity,

    projection:
      product.projection && product.projection.trim()
        ? product.projection.trim()
        : defaultProfile.projection,

    whenToWear:
      dbWhenToWear && Object.keys(dbWhenToWear).length > 0
        ? dbWhenToWear
        : defaultProfile.whenToWear,

    description:
      product.description && product.description.trim()
        ? product.description
        : defaultProfile.description,
  };

  const shortDescription = getShortDescription(
    profile.description,
    profile,
    product
  );

  // Season icon helper
  const weatherLower = (product.weather || "").toLowerCase();

  const SeasonIcon = weatherLower.includes("all")
    ? Droplets
    : weatherLower.includes("winter")
    ? Snowflake
    : weatherLower.includes("summer")
    ? Sun
    : Leaf;

  return (
    <Container className="py-6 sm:py-10">
      {/* Breadcrumb Navigation */}
      <nav className="mb-5 flex items-center gap-2 text-xs text-[#8e8a82]">
        <Link to="/" className="transition-colors hover:text-[#c6a15b]">
          Home
        </Link>

        <span>/</span>

        <Link
          to="/products"
          className="transition-colors hover:text-[#c6a15b]"
        >
          Collection
        </Link>

        <span>/</span>

        <span className="max-w-[200px] truncate text-[#f4efe6] sm:max-w-none">
          {product.name}
        </span>
      </nav>

      {/* Main Product Showcase */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[420px_1fr] lg:gap-10">
        {/* Left Column: Fragrance Image */}
        <div className="w-full">
          <div className="sticky top-28">
            <div className="group w-full max-w-[400px] sm:max-w-[420px]">
              <ProductImage
                src={product.image_url}
                alt={product.name}
                aspectRatio="aspect-[4/5]"
                paddingClassName="p-[15px]"
                containerClassName="rounded-2xl shadow-xl"
                hoverZoom={!allSoldOut}
                imageClassName={allSoldOut ? "opacity-100 saturate-[0.88] contrast-[1.03]" : ""}
              >
                {allSoldOut && (
                  <>
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 z-[5] rounded-2xl bg-[radial-gradient(circle_at_center,rgba(14,14,12,0.03)_36%,rgba(10,10,9,0.34)_100%)]"
                    >
                      <div className="absolute inset-0 rounded-2xl bg-gradient-to-tr from-[#0b0b09]/25 via-transparent to-[#0b0b09]/15" />
                    </div>
                    <div className="pointer-events-none absolute left-3.5 top-3.5 sm:left-4 sm:top-4 z-10 inline-flex items-center gap-2 rounded-full border border-[#c6a15b]/55 bg-[#10100e]/88 px-3.5 py-1.5 text-[11px] sm:text-[12px] leading-none font-bold uppercase tracking-[0.2em] text-[#f4efe6] shadow-[0_2px_12px_rgba(198,161,91,0.14)] backdrop-blur-md">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#d8c08a]" />
                      <span>Sold Out</span>
                    </div>
                  </>
                )}
              </ProductImage>
            </div>

            {/* Trust Highlights */}
            <div className="mt-4 grid max-w-[400px] grid-cols-2 gap-3 text-xs text-[#8e8a82] sm:max-w-[420px]">
              <div className="rounded-2xl flex items-center gap-2 border border-white/10 bg-[#151512] p-3">
                <ShieldCheck
                  size={16}
                  className="shrink-0 text-[#c6a15b]"
                />
                <span>100% Genuine Formula</span>
              </div>

              <div className="rounded-2xl flex items-center gap-2 border border-white/10 bg-[#151512] p-3">
                <Droplets
                  size={16}
                  className="shrink-0 text-[#c6a15b]"
                />
                <span>Precision Glass Spray</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Product Information */}
        <div className="flex min-w-0 flex-col">
          {/* Brand, Category & Gender */}
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.25em] text-[#c6a15b]">
              {product.brand || profile.brand || "FRAGRANCE"}
            </span>

            {product.category && (
              <>
                <span className="h-1 w-1 rounded-full bg-white/20" />
                <span className="text-[11px] uppercase tracking-wider text-[#8e8a82]">
                  {product.category}
                </span>
              </>
            )}

            <span className="h-1 w-1 rounded-full bg-white/20" />

            <span className="text-[11px] uppercase tracking-wider text-[#8e8a82]">
              {genderLabel}
            </span>
          </div>

          {/* Fragrance Name & Wishlist Save */}
          <div className="mt-2 flex items-start justify-between gap-3">
            <h1 className="font-display text-2xl leading-tight tracking-tight text-[#f4efe6] sm:text-3xl lg:text-4xl">
              {product.name}
            </h1>
            <WishlistButton
              active={isWishlisted(product.id)}
              onToggle={() => toggleWishlist(product)}
              label={product.name}
              size="md"
              showLabel
              className="shrink-0 mt-0.5"
            />
          </div>

          {/* Short Description */}
          {shortDescription && (
            <p className="mt-3 border-l-2 border-[#c6a15b] py-0.5 pl-3 text-xs leading-relaxed text-[#c5c1b9] sm:text-[13px]">
              {shortDescription}
            </p>
          )}

          {/* Two-Column Purchase Area: Purchase Card (Left) & Specifications (Right) */}
          <div className="mt-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-2 lg:gap-5">
            {/* Left Column: Purchase & Decant Sizing Card */}
            <div className="w-full rounded-2xl border border-[#c6a15b]/30 bg-[#151512] p-4 shadow-lg sm:p-4.5">
              {/* Price & Size */}
              <div className="flex items-baseline justify-between gap-2 border-b border-white/10 pb-3">
                <div>
                  <span className="mb-0.5 block text-[10px] uppercase tracking-wider text-[#8e8a82]">
                    Price
                  </span>

                  <span className="font-display text-2xl text-[#f4efe6] sm:text-3xl">
                    ₹{currentPrice * quantity}
                  </span>
                </div>

                {selectedVariant && (
                  <span className="rounded-full border border-[#c6a15b]/30 bg-[#c6a15b]/10 px-2.5 py-0.5 text-right text-[11px] font-medium text-[#c6a15b] sm:text-xs">
                    {quantity > 1 ? `${quantity} × ` : ""}
                    {formatVariantLabel(selectedVariant.size_ml, selectedVariant.variant_type)}
                  </span>
                )}
              </div>

              {/* Variant Selector */}
              {product.variants && product.variants.length > 0 && (
                <div className="mt-3">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-[#f4efe6] sm:text-xs">
                      Select Size / Edition
                    </span>

                    {selectedVariant &&
                      normalizeVariantType(selectedVariant.variant_type) !== "full_bottle" &&
                      SPRAY_ESTIMATES[Number(selectedVariant.size_ml)] && (
                        <span className="text-[11px] text-[#c6a15b]">
                          {SPRAY_ESTIMATES[Number(selectedVariant.size_ml)]}
                        </span>
                      )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {activeVariants.map((variant) => {
                      const isSelected =
                        selectedVariant?.id === variant.id;

                      const variantSoldOut =
                        Number(variant.stock ?? 0) <= 0;

                      const variantLabel = formatVariantLabel(
                        variant.size_ml,
                        variant.variant_type,
                        { uppercase: true }
                      );

                      return (
                        <button
                          key={variant.id}
                          type="button"
                          disabled={variantSoldOut}
                          onClick={() => {
                            if (!variantSoldOut) {
                              setSelectedVariant(variant);
                            }
                          }}
                          className={`rounded-2xl relative flex flex-col items-center justify-center border px-2.5 py-2 text-center transition ${
                            variantSoldOut
                              ? "border-white/10 bg-[#141412] text-[#7a756c] opacity-45 cursor-not-allowed"
                              : isSelected
                              ? "border-[#c6a15b] bg-[#c6a15b]/15 text-[#f4efe6] shadow-[0_0_8px_rgba(198,161,91,0.2)] cursor-pointer"
                              : "border-white/15 bg-[#171715] text-[#c5c1b9] hover:border-[#c6a15b]/60 cursor-pointer"
                          }`}
                        >
                          <span className={`text-[10px] sm:text-[11px] font-semibold tracking-wider leading-tight ${variantSoldOut ? "line-through" : ""}`}>
                            {variantLabel}
                          </span>

                          <span className="mt-0.5 text-[11px] sm:text-xs">
                            {variantSoldOut ? (
                              <span className="font-semibold tracking-tight text-[#8e8a82]">
                                Sold Out
                              </span>
                            ) : (
                              <span className="text-[#c6a15b]">
                                ₹{variant.price}
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <p className="mt-1.5 text-[10px] text-[#8e8a82]">
                    *Official samples and full bottles are factory-sealed originals; decants use fine-mist glass atomizers.
                  </p>
                </div>
              )}

              {/* Quantity Selector & Action Buttons */}
              {isSoldOut ? (
                <div className="mt-3 space-y-2">
                  <div className="flex items-center justify-between rounded-2xl border border-[#b8845a]/40 bg-[#1a1612] p-2.5 text-xs">
                    <div className="flex items-center gap-2 text-[#e6d6c2]">
                      <XCircle size={14} className="shrink-0 text-[#d49a6a]" />
                      <span>
                        {selectedVariant
                          ? `${formatVariantLabel(selectedVariant.size_ml, selectedVariant.variant_type)} is currently `
                          : "This fragrance is currently "}
                        <strong>Sold Out</strong>.
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setNotifySubmitted(false);
                      setNotifyModalOpen(true);
                    }}
                    className="flex h-9.5 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-[#c6a15b] bg-[#c6a15b] text-[11px] font-semibold uppercase tracking-[0.18em] text-[#11110f] shadow-md transition hover:bg-[#d8c08a] sm:h-10 sm:text-xs"
                  >
                    <Bell size={14} />
                    Notify Me When Available
                  </button>
                </div>
              ) : (
                <div className="mt-3.5 space-y-2.5">
                  <div className="flex items-center gap-2.5">
                    {/* Quantity Stepper */}
                    <div className="rounded-2xl flex h-9.5 shrink-0 items-center border border-white/15 bg-[#171715] sm:h-10">
                      <button
                        type="button"
                        aria-label="Decrease quantity"
                        onClick={() =>
                          setQuantity((q) => Math.max(1, q - 1))
                        }
                        className="rounded-2xl flex h-full w-8 cursor-pointer items-center justify-center text-[#c5c1b9] transition-colors hover:text-[#c6a15b] sm:w-9"
                      >
                        <Minus size={13} />
                      </button>

                      <span className="w-7 text-center text-xs font-semibold text-[#f4efe6] sm:text-[13px]">
                        {quantity}
                      </span>

                      <button
                        type="button"
                        aria-label="Increase quantity"
                        onClick={() =>
                          setQuantity((q) =>
                            Math.min(q + 1, Number(selectedVariant?.stock ?? 99))
                          )
                        }
                        disabled={
                          quantity >= Number(selectedVariant?.stock ?? 0)
                        }
                        className="rounded-2xl flex h-full w-8 cursor-pointer items-center justify-center text-[#c5c1b9] transition-colors hover:text-[#c6a15b] disabled:opacity-30 disabled:cursor-not-allowed sm:w-9"
                      >
                        <Plus size={13} />
                      </button>
                    </div>

                    {/* Add to Bag */}
                    <SquashAddButton
                      onClick={handleAddToCart}
                      feedbackActive={added}
                      className={`rounded-2xl flex h-9.5 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 border text-[10px] font-semibold uppercase tracking-[0.16em] transition-colors duration-300 sm:h-10 sm:gap-2 sm:text-xs sm:tracking-[0.18em] ${
                        added
                          ? "border-[#c6a15b] bg-[#c6a15b] text-[#11110f] shadow-[0_0_24px_rgba(198,161,91,0.4)]"
                          : "border-[#c6a15b] text-[#c6a15b] hover:bg-[#c6a15b] hover:text-[#11110f]"
                      }`}
                    >
                      {added ? (
                        <>
                          <Check
                            size={14}
                            strokeWidth={2.5}
                            className="shrink-0"
                          />
                          <span className="truncate">Added to Bag</span>
                        </>
                      ) : (
                        <>
                          <ShoppingBag
                            size={14}
                            strokeWidth={1.5}
                            className="shrink-0"
                          />
                          <span className="truncate">Add to Bag</span>
                        </>
                      )}
                    </SquashAddButton>
                  </div>

                  {/* Low Stock Urgency Alert */}
                  {Number(selectedVariant?.stock ?? 0) > 0 &&
                    Number(selectedVariant?.stock ?? 0) <= 3 && (
                      <p className="text-[11px] font-medium text-amber-400/90 flex items-center gap-1.5 pt-0.5">
                        <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
                        Only {selectedVariant.stock} bottle
                        {Number(selectedVariant.stock) === 1 ? "" : "s"} left in stock — order soon
                      </p>
                    )}

                  {/* Buy Now */}
                  <button
                    type="button"
                    onClick={handleBuyNow}
                    className="rounded-2xl flex h-10 w-full cursor-pointer items-center justify-center gap-2 border border-[#c6a15b] bg-[#c6a15b] text-[11px] font-semibold uppercase tracking-[0.18em] text-[#11110f] shadow-md transition-colors hover:bg-[#d8c08a] sm:h-10.5 sm:text-xs"
                  >
                    Buy It Now
                    <ArrowRight size={13} />
                  </button>
                </div>
              )}
            </div>

            {/* Right Column: Fragrance Specifications & Performance Card */}
            <div className="flex min-w-0 w-full flex-col justify-between rounded-2xl border border-[#c6a15b]/30 bg-[#151512] p-4 shadow-lg sm:p-4.5">
              <div className="min-w-0">
                {/* Header */}
                <div className="border-b border-white/10 pb-3">
                  <span className="mb-0.5 block text-[10px] uppercase tracking-wider text-[#8e8a82]">
                    Olfactory Profile
                  </span>
                  <h3 className="font-display text-base text-[#f4efe6] sm:text-lg">
                    Specifications & Performance
                  </h3>
                </div>

                {/* Spec Tiles Grid */}
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
                  {/* Category */}
                  <div className="flex h-full min-w-0 max-w-full flex-col justify-between rounded-2xl border border-white/10 bg-[#171715] p-2.5">
                    <div className="mb-1 flex min-w-0 items-center gap-1.5 text-[#8e8a82]">
                      <Crown size={13} className="shrink-0 text-[#c6a15b]" />
                      <span className="min-w-0 break-words text-[10px] uppercase tracking-wide sm:text-[11px]">Category</span>
                    </div>
                    <p className="min-w-0 max-w-full whitespace-normal break-words font-medium leading-snug text-[#f4efe6]">
                      {product.category || "Designer"}
                    </p>
                  </div>

                  {/* Concentration */}
                  <div className="flex h-full min-w-0 max-w-full flex-col justify-between rounded-2xl border border-white/10 bg-[#171715] p-2.5">
                    <div className="mb-1 flex min-w-0 items-center gap-1.5 text-[#8e8a82]">
                      <Flame size={13} className="shrink-0 text-[#c6a15b]" />
                      <span className="min-w-0 break-words text-[10px] uppercase tracking-wide sm:text-[11px]">Concentration</span>
                    </div>
                    <p className="min-w-0 max-w-full whitespace-normal break-words font-medium leading-snug text-[#f4efe6]">
                      {product.type || "Eau de Parfum"}
                    </p>
                  </div>

                  {/* Season */}
                  <div className="flex h-full min-w-0 max-w-full flex-col justify-between rounded-2xl border border-white/10 bg-[#171715] p-2.5">
                    <div className="mb-1 flex min-w-0 items-center gap-1.5 text-[#8e8a82]">
                      <SeasonIcon size={13} className="shrink-0 text-[#c6a15b]" />
                      <span className="min-w-0 break-words text-[10px] uppercase tracking-wide sm:text-[11px]">Season</span>
                    </div>
                    <p className="min-w-0 max-w-full whitespace-normal break-words font-medium leading-snug text-[#f4efe6]">
                      {product.weather || "All-Season"}
                    </p>
                  </div>

                  {/* Gender */}
                  <div className="flex h-full min-w-0 max-w-full flex-col justify-between rounded-2xl border border-white/10 bg-[#171715] p-2.5">
                    <div className="mb-1 flex min-w-0 items-center gap-1.5 text-[#8e8a82]">
                      <svg
                        className="h-3 w-3 shrink-0 text-[#c6a15b] sm:h-3.5 sm:w-3.5"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <circle cx="9" cy="9" r="6" />
                        <line x1="13.5" y1="4.5" x2="20" y2="4.5" />
                        <line x1="20" y1="4.5" x2="20" y2="11" />
                        <circle
                          cx="15"
                          cy="15"
                          r="5"
                          strokeDasharray="3 3"
                          opacity="0.6"
                        />
                      </svg>
                      <span className="min-w-0 break-words text-[10px] uppercase tracking-wide sm:text-[11px]">Gender</span>
                    </div>
                    <p className="min-w-0 max-w-full whitespace-normal break-words font-medium leading-snug text-[#f4efe6]">
                      {genderLabel}
                    </p>
                  </div>

                  {/* Longevity */}
                  <div className="flex h-full min-w-0 max-w-full flex-col justify-between rounded-2xl border border-white/10 bg-[#171715] p-2.5">
                    <div className="mb-1 flex min-w-0 items-center gap-1.5 text-[#8e8a82]">
                      <Droplets size={13} className="shrink-0 text-[#c6a15b]" />
                      <span className="min-w-0 break-words text-[10px] uppercase tracking-wide sm:text-[11px]">Longevity</span>
                    </div>
                    <p className="min-w-0 max-w-full whitespace-normal break-words font-medium leading-snug text-[#f4efe6]">
                      {profile.longevity || "8 – 10 Hours"}
                    </p>
                  </div>

                  {/* Projection */}
                  <div className="flex h-full min-w-0 max-w-full flex-col justify-between rounded-2xl border border-white/10 bg-[#171715] p-2.5">
                    <div className="mb-1 flex min-w-0 items-center gap-1.5 text-[#8e8a82]">
                      <Wind size={13} className="shrink-0 text-[#c6a15b]" />
                      <span className="min-w-0 break-words text-[10px] uppercase tracking-wide sm:text-[11px]">Projection</span>
                    </div>
                    <p className="min-w-0 max-w-full whitespace-normal break-words font-medium leading-snug text-[#c6a15b]">
                      {profile.projection || "Moderate"}
                    </p>
                  </div>
                </div>

                {/* Scent Character if available */}
                {profile.vibe && (
                  <div className="mt-2.5 rounded-2xl border border-[#c6a15b]/20 bg-[#c6a15b]/5 px-2.5 py-1.5 text-[11px] text-[#c5c1b9]">
                    <span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-[#c6a15b]">
                      Character:
                    </span>
                    <span className="italic">"{profile.vibe}"</span>
                  </div>
                )}
              </div>

              
            </div>
          </div>

          {/* Main Accords */}
          {profile.accords && profile.accords.length > 0 && (
            <MainAccords accords={profile.accords} />
          )}

          {/* Perfume Pyramid */}
          <PerfumePyramid
            topNotes={profile.topNotes}
            middleNotes={profile.middleNotes}
            baseNotes={profile.baseNotes}
            vibe={profile.vibe}
          />

          {/* When to Wear */}
                    <WhenToWear
            whenToWear={profile.whenToWear}
            weather={product.weather}
          />
        </div>
      </div>

      {/* Product-Specific Customer Reviews */}
      <ProductReviews
        productId={id}
        productName={product?.name}
        productImage={product?.image_url}
      />

      {/* Customer Restock Notification Modal */}
      {notifyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-md rounded-2xl border border-[#c6a15b]/40 bg-[#151512] p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setNotifyModalOpen(false)}
              aria-label="Close notification dialog"
              className="rounded-2xl absolute right-4 top-4 cursor-pointer text-[#8e8a82] hover:text-[#f4efe6]"
            >
              ✕
            </button>

            <div className="flex items-start gap-4">
              <div className="shrink-0 rounded-full border border-[#c6a15b]/30 bg-[#c6a15b]/10 p-3 text-[#c6a15b]">
                <Bell size={24} />
              </div>

              <div>
                <h3 className="text-base font-semibold text-[#f4efe6]">
                  Notify Me When Back in Stock
                </h3>

                <p className="mt-1 text-xs text-[#c5c1b9]">
                  We'll send you an instant alert the moment{" "}
                  <strong>
                    {product.name} ({selectedVariant ? formatVariantLabel(selectedVariant.size_ml, selectedVariant.variant_type) : ""})
                  </strong>{" "}
                  is restocked.
                </p>
              </div>
            </div>

            {notifySubmitted ? (
              <div className="mt-5 space-y-2 rounded-2xl border border-[#c6a15b]/40 bg-[#c6a15b]/10 p-4 text-center text-xs text-[#f4efe6]">
                <Check
                  size={28}
                  className="mx-auto text-[#c6a15b]"
                />

                <p className="text-sm font-semibold text-[#f4efe6]">
                  You're on the priority list!
                </p>

                <p className="text-[#c5c1b9]">
                  We've registered your notification request and will
                  contact you as soon as bottles are back in stock.
                </p>

                <button
                  type="button"
                  onClick={() => setNotifyModalOpen(false)}
                  className="mt-3 cursor-pointer rounded-2xl border border-[#c6a15b]/50 px-5 py-2 text-xs font-semibold text-[#c6a15b] transition hover:bg-[#c6a15b]/15"
                >
                  Close
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleNotifySubmit}
                className="mt-5 space-y-4"
              >
                <div>
                  <label className="mb-1.5 block text-xs uppercase tracking-wider text-[#8e8a82]">
                    Email Address or WhatsApp Number
                  </label>

                  <input
                    type="text"
                    required
                    value={notifyContact}
                    onChange={(e) => setNotifyContact(e.target.value)}
                    placeholder="e.g. yourname@gmail.com or +91 98765 43210"
                    className="w-full rounded-2xl border border-white/20 bg-[#11110f] px-3.5 py-2.5 text-xs text-[#f4efe6] focus:outline-none focus:ring-1 focus:ring-[#c6a15b]"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setNotifyModalOpen(false)}
                    className="cursor-pointer rounded-2xl border border-white/15 px-4 py-2 text-xs font-medium text-[#c5c1b9] transition hover:bg-white/5"
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    disabled={notifyLoading}
                    className="flex cursor-pointer items-center gap-2 rounded-2xl bg-[#c6a15b] px-5 py-2 text-xs font-semibold text-[#11110f] transition hover:bg-[#d8c08a] disabled:opacity-50"
                  >
                    {notifyLoading
                      ? "Registering..."
                      : "Submit Alert Request"}
                    <Send size={13} />
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </Container>
  );
}
