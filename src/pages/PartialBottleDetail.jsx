import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Crown,
  Droplets,
  Flame,
  Leaf,
  Minus,
  PackageCheck,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Snowflake,
  Sparkles,
  Sun,
  Wind,
} from "lucide-react";
import Container from "../components/ui/Container";
import ProductImage from "../components/common/ProductImage";
import { SquashAddButton } from "../components/common/MotionButtons";
import MainAccords from "../components/product/MainAccords";
import PerfumePyramid from "../components/product/PerfumePyramid";
import WhenToWear from "../components/product/WhenToWear";
import { getPerfumeProfile } from "../data/perfumeNotes";
import { getPartialBottleById } from "../services/api";
import { useCart } from "../context/CartContext";

function formatInr(value) {
  return `₹${Number(value || 0).toLocaleString("en-IN")}`;
}

function parseJsonField(val, fallback) {
  if (!val) return fallback;
  if (typeof val === "object") return val;
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
}

export default function PartialBottleDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addPartialBottleToCart } = useCart();

  const [fetchState, setFetchState] = useState({ forId: null, bottle: null, error: "" });
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);

  const loading = fetchState.forId !== String(id);
  const bottle = loading ? null : fetchState.bottle;
  const error = loading ? "" : fetchState.error;

  useEffect(() => {
    let active = true;

    getPartialBottleById(id)
      .then((data) => {
        if (!active) return;
        setFetchState({ forId: String(id), bottle: data, error: "" });
        setQuantity(1);
        document.title = `${data.name} (${data.remainingMl}ml / ${data.totalMl}ml Partial) — The Decant Bar`;
      })
      .catch((err) => {
        if (active) {
          setFetchState({
            forId: String(id),
            bottle: null,
            error: err.message || "Could not load partial bottle details.",
          });
        }
      });

    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return (
      <Container className="py-10 sm:py-14 animate-pulse">
        <div className="mb-5 flex items-center gap-2">
          <div className="h-3 w-12 rounded bg-white/10" />
          <span className="text-white/20">/</span>
          <div className="h-3 w-24 rounded bg-white/10" />
          <span className="text-white/20">/</span>
          <div className="h-3 w-32 rounded bg-white/10" />
        </div>
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[420px_1fr] lg:gap-10">
          <div className="aspect-[4/5] w-full max-w-[420px] rounded-2xl border border-white/10 bg-[#171715]" />
          <div className="space-y-4">
            <div className="h-4 w-32 rounded bg-[#c6a15b]/20" />
            <div className="h-9 w-3/4 rounded bg-white/10" />
            <div className="h-24 w-full rounded-2xl bg-white/5" />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="h-56 rounded-2xl bg-[#151512]" />
              <div className="h-56 rounded-2xl bg-[#151512]" />
            </div>
          </div>
        </div>
      </Container>
    );
  }

  if (error || !bottle) {
    return (
      <Container className="py-20 text-center">
        <div className="mx-auto max-w-md rounded-2xl border border-white/10 bg-[#171715] p-8">
          <h2 className="font-display text-2xl text-[#f4efe6] mb-2">
            Partial Bottle Not Found
          </h2>
          <p className="text-sm text-[#8e8a82] mb-6">
            {error || "This partial bottle listing may have sold out or been removed."}
          </p>
          <Link
            to="/partial-bottles"
            className="inline-flex items-center gap-2 rounded-full bg-[#c6a15b] px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.15em] text-[#11110f]"
          >
            <ArrowLeft size={14} />
            Back to Partial Bottles
          </Link>
        </div>
      </Container>
    );
  }

  const remainingMl = Number(bottle.remainingMl) || 0;
  const totalMl = Math.max(remainingMl, Number(bottle.totalMl) || 100);
  const fillPct = Math.max(1, Math.min(100, Math.round((remainingMl / totalMl) * 100)));
  const stock = Number(bottle.stock) || 0;
  const isSoldOut = stock <= 0;

  const hasSavings =
    bottle.originalPrice != null && Number(bottle.originalPrice) > Number(bottle.price);
  const savingsPct = hasSavings
    ? Math.round(
        ((Number(bottle.originalPrice) - Number(bottle.price)) / Number(bottle.originalPrice)) * 100
      )
    : 0;

  const catalog = bottle.catalogProduct || null;
  const mergedForProfile = {
    name: bottle.name,
    brand: bottle.brand,
    category: bottle.category,
    gender: catalog?.gender || "Unisex",
    weather: catalog?.weather || "All-Season",
    type: catalog?.type || "EDP",
    description: catalog?.description || bottle.description || "",
  };

  const defaultProfile = getPerfumeProfile(mergedForProfile);
  const dbAccords = parseJsonField(catalog?.accords, null);
  const dbWhenToWear = parseJsonField(catalog?.when_to_wear, null);

  const profile = {
    ...defaultProfile,
    topNotes:
      Array.isArray(catalog?.top_notes) && catalog.top_notes.length > 0
        ? catalog.top_notes
        : defaultProfile.topNotes,
    middleNotes:
      Array.isArray(catalog?.middle_notes) && catalog.middle_notes.length > 0
        ? catalog.middle_notes
        : defaultProfile.middleNotes,
    baseNotes:
      Array.isArray(catalog?.base_notes) && catalog.base_notes.length > 0
        ? catalog.base_notes
        : defaultProfile.baseNotes,
    accords:
      Array.isArray(dbAccords) && dbAccords.length > 0
        ? dbAccords
        : defaultProfile.accords,
    vibe:
      catalog?.vibe && catalog.vibe.trim()
        ? catalog.vibe.trim()
        : defaultProfile.vibe,
    longevity:
      catalog?.longevity && catalog.longevity.trim()
        ? catalog.longevity.trim()
        : defaultProfile.longevity,
    projection:
      catalog?.projection && catalog.projection.trim()
        ? catalog.projection.trim()
        : defaultProfile.projection,
    whenToWear:
      dbWhenToWear && Object.keys(dbWhenToWear).length > 0
        ? dbWhenToWear
        : defaultProfile.whenToWear,
    description:
      bottle.description && bottle.description.trim()
        ? bottle.description.trim()
        : catalog?.description && catalog.description.trim()
        ? catalog.description.trim()
        : defaultProfile.description,
  };

  const catalogFullDescription =
    catalog?.description &&
    catalog.description.trim() &&
    catalog.description.trim() !== (bottle.description || "").trim()
      ? catalog.description.trim()
      : !bottle.description?.trim()
      ? profile.description
      : "";

  const genderLabel =
    mergedForProfile.gender === "M/W"
      ? "Unisex"
      : mergedForProfile.gender === "M"
      ? "Men"
      : mergedForProfile.gender === "W"
      ? "Women"
      : mergedForProfile.gender || "Unisex";

  const weatherLower = (mergedForProfile.weather || "").toLowerCase();
  const SeasonIcon = weatherLower.includes("all")
    ? Droplets
    : weatherLower.includes("winter")
    ? Snowflake
    : weatherLower.includes("summer")
    ? Sun
    : Leaf;

  const handleAddToCart = () => {
    if (isSoldOut) return;
    const ok = addPartialBottleToCart(bottle, quantity);
    if (ok) {
      setAdded(true);
      window.setTimeout(() => setAdded(false), 1800);
    }
  };

  const handleBuyNow = () => {
    if (isSoldOut) return;
    const ok = addPartialBottleToCart(bottle, quantity);
    if (ok) navigate("/checkout");
  };

  return (
    <Container className="py-6 sm:py-10">
      {/* Breadcrumb Navigation */}
      <nav className="mb-5 flex items-center gap-2 text-xs text-[#8e8a82]">
        <Link to="/" className="transition-colors hover:text-[#c6a15b]">
          Home
        </Link>
        <span>/</span>
        <Link to="/partial-bottles" className="transition-colors hover:text-[#c6a15b]">
          Partial Bottles
        </Link>
        <span>/</span>
        <span className="max-w-[200px] truncate text-[#f4efe6] sm:max-w-none">
          {bottle.name}
        </span>
      </nav>

      {/* Main Showcase (mirrors ProductDetail layout) */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[420px_1fr] lg:gap-10">
        {/* Left Column: Bottle Photo */}
        <div className="w-full">
          <div className="sticky top-28">
            <div className="group relative w-full max-w-[400px] sm:max-w-[420px]">
              <ProductImage
                src={bottle.imageUrl || bottle.image_url}
                alt={`${bottle.name} (${remainingMl}ml / ${totalMl}ml partial bottle)`}
                aspectRatio="aspect-[4/5]"
                paddingClassName="p-[15px]"
                containerClassName="rounded-2xl shadow-xl"
                hoverZoom={!isSoldOut}
                imageClassName={isSoldOut ? "opacity-90 saturate-[0.85]" : ""}
              >
                {/* Volume Badge */}
                <div className="pointer-events-none absolute left-3.5 top-3.5 z-10 inline-flex items-center gap-1.5 rounded-full border border-[#c6a15b]/45 bg-[#10100e]/90 px-3 py-1.5 text-[11px] font-semibold text-[#f4efe6] backdrop-blur-md">
                  <Droplets size={12} className="text-[#c6a15b]" />
                  <span>
                    {remainingMl}ml / {totalMl}ml left
                  </span>
                </div>

                {/* Box / Savings Badges */}
                <div className="pointer-events-none absolute right-3.5 top-3.5 z-10 flex flex-col items-end gap-1.5">
                  {bottle.boxIncluded && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-[#10100e]/90 px-2.5 py-1 text-[10px] uppercase tracking-wider text-emerald-300 backdrop-blur-md">
                      <PackageCheck size={11} />
                      With Box
                    </span>
                  )}
                  {hasSavings && savingsPct > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#c6a15b] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#11110f]">
                      <Sparkles size={10} />
                      Save {savingsPct}%
                    </span>
                  )}
                </div>
              </ProductImage>
            </div>

            {/* Trust Highlights */}
            <div className="mt-4 grid max-w-[400px] grid-cols-2 gap-3 text-xs text-[#8e8a82] sm:max-w-[420px]">
              <div className="rounded-2xl flex items-center gap-2 border border-white/10 bg-[#151512] p-3">
                <ShieldCheck size={16} className="shrink-0 text-[#c6a15b]" />
                <span>100% Authentic Flacon</span>
              </div>
              <div className="rounded-2xl flex items-center gap-2 border border-white/10 bg-[#151512] p-3">
                <Droplets size={16} className="shrink-0 text-[#c6a15b]" />
                <span>Verified {remainingMl}ml Fill</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Info, Purchase Card & Full Description */}
        <div className="flex min-w-0 flex-col">
          {/* Eyebrow */}
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.25em] text-[#c6a15b]">
              {bottle.brand || profile.brand || "FRAGRANCE"}
            </span>
            {bottle.category && (
              <>
                <span className="h-1 w-1 rounded-full bg-white/20" />
                <span className="text-[11px] uppercase tracking-wider text-[#8e8a82]">
                  {bottle.category}
                </span>
              </>
            )}
            <span className="h-1 w-1 rounded-full bg-white/20" />
            <span className="text-[11px] uppercase tracking-wider text-[#8e8a82]">
              {genderLabel}
            </span>
            <span className="h-1 w-1 rounded-full bg-white/20" />
            <span className="text-[11px] uppercase tracking-wider text-[#d8c08a]">
              Partial Retail Bottle
            </span>
          </div>

          <h1 className="mt-2 font-display text-2xl leading-tight tracking-tight text-[#f4efe6] sm:text-3xl lg:text-4xl">
            {bottle.name}
          </h1>

          {/* Primary Description */}
          {(bottle.description || profile.description) && (
            <p className="mt-3 border-l-2 border-[#c6a15b] py-0.5 pl-3 text-xs leading-relaxed text-[#c5c1b9] sm:text-[13px]">
              {bottle.description || profile.description}
            </p>
          )}

          {/* Full Catalog Description (if admin added extra condition note on top of catalog story) */}
          {catalogFullDescription && (
            <div className="mt-3 rounded-2xl border border-white/10 bg-[#151512]/80 p-3.5 text-xs leading-relaxed text-[#c5c1b9]">
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#c6a15b]">
                Full Fragrance Story
              </p>
              <p>{catalogFullDescription}</p>
            </div>
          )}

          {/* Two-Column Action & Specifications */}
          <div className="mt-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-2 lg:gap-5">
            {/* Left: Partial Purchase Card */}
            <div className="w-full rounded-2xl border border-[#c6a15b]/30 bg-[#151512] p-4 shadow-lg sm:p-5">
              <div className="flex items-baseline justify-between gap-2 border-b border-white/10 pb-3">
                <div>
                  <span className="mb-0.5 block text-[10px] uppercase tracking-wider text-[#8e8a82]">
                    Partial Bottle Price
                  </span>
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-display text-2xl text-[#f4efe6] sm:text-3xl">
                      {formatInr(bottle.price * quantity)}
                    </span>
                    {hasSavings && (
                      <span className="text-xs text-[#8e8a82] line-through">
                        {formatInr(bottle.originalPrice * quantity)}
                      </span>
                    )}
                  </div>
                </div>

                <span className="rounded-full border border-[#c6a15b]/35 bg-[#c6a15b]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#c6a15b]">
                  {remainingMl}ml / {totalMl}ml
                </span>
              </div>

              {/* Fill Bar */}
              <div className="mt-3.5 rounded-xl border border-white/5 bg-[#0e0e0c]/80 p-3">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-[#8e8a82]">Measured Liquid Level</span>
                  <span className="font-medium text-[#f4efe6]">
                    {remainingMl}ml / {totalMl}ml ({fillPct}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#9e7c3e] via-[#c6a15b] to-[#e6c885]"
                    style={{ width: `${fillPct}%` }}
                  />
                </div>
              </div>

              {/* Condition & Stock Details */}
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl border border-white/10 bg-[#171715] px-3 py-2">
                  <span className="block text-[10px] uppercase tracking-wider text-[#8e8a82]">
                    Presentation
                  </span>
                  <span className="mt-0.5 block font-medium text-[#f4efe6]">
                    {bottle.boxIncluded ? "With Original Box" : "Bottle & Cap Only"}
                  </span>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#171715] px-3 py-2">
                  <span className="block text-[10px] uppercase tracking-wider text-[#8e8a82]">
                    {bottle.batchCode ? "Batch Code" : "Availability"}
                  </span>
                  <span className="mt-0.5 block font-medium text-[#f4efe6] truncate">
                    {bottle.batchCode
                      ? bottle.batchCode
                      : isSoldOut
                      ? "Sold Out"
                      : `${stock} Available`}
                  </span>
                </div>
              </div>

              {/* Quantity & Stock Status */}
              <div className="mt-3.5 flex items-center justify-between gap-3">
                {stock > 1 ? (
                  <div className="inline-flex items-center rounded-xl border border-white/15 bg-[#11110f]">
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      disabled={quantity <= 1}
                      aria-label="Decrease quantity"
                      className="px-2.5 py-1.5 text-[#c5c1b9] hover:text-[#f4efe6] disabled:opacity-40 cursor-pointer"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="px-2.5 text-xs font-semibold tabular-nums text-[#f4efe6]">
                      {quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.min(stock, q + 1))}
                      disabled={quantity >= stock}
                      aria-label="Increase quantity"
                      className="px-2.5 py-1.5 text-[#c5c1b9] hover:text-[#f4efe6] disabled:opacity-40 cursor-pointer"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] uppercase tracking-wider text-[#8e8a82]">
                    Single Unique Drop
                  </span>
                )}

                <span
                  className={`text-xs font-medium ${
                    isSoldOut
                      ? "text-rose-400"
                      : stock === 1
                      ? "text-[#d8b46d]"
                      : "text-emerald-400"
                  }`}
                >
                  {isSoldOut
                    ? "Sold Out"
                    : stock === 1
                    ? "Only 1 bottle left"
                    : `${stock} bottles in stock`}
                </span>
              </div>

              {/* Action Buttons */}
              <div className="mt-4 flex flex-col sm:flex-row gap-2.5">
                <SquashAddButton
                  onClick={handleAddToCart}
                  disabled={isSoldOut}
                  feedbackActive={added}
                  className={`flex-1 inline-flex items-center justify-center gap-2 rounded-full px-5 py-3 text-xs font-semibold uppercase tracking-[0.14em] transition-colors ${
                    isSoldOut
                      ? "cursor-not-allowed border border-white/10 bg-white/5 text-[#8e8a82]"
                      : added
                      ? "bg-emerald-500 text-[#0e0e0c]"
                      : "bg-[#c6a15b] text-[#0e0e0c] hover:bg-[#d8b46d]"
                  }`}
                >
                  {isSoldOut ? (
                    <span>Sold Out</span>
                  ) : added ? (
                    <>
                      <Check size={15} strokeWidth={2.5} />
                      <span>Added to Bag</span>
                    </>
                  ) : (
                    <>
                      <ShoppingBag size={15} />
                      <span>Add to Cart</span>
                    </>
                  )}
                </SquashAddButton>

                {!isSoldOut && (
                  <button
                    type="button"
                    onClick={handleBuyNow}
                    className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#c6a15b]/50 bg-[#c6a15b]/10 px-5 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-[#d8c08a] hover:bg-[#c6a15b]/20 transition-colors cursor-pointer"
                  >
                    <span>Buy Now</span>
                    <ArrowRight size={14} />
                  </button>
                )}
              </div>

              {bottle.productId && (
                <Link
                  to={`/product/${bottle.productId}`}
                  className="mt-3.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#11110f] px-3 py-2 text-[11px] text-[#c5c1b9] hover:border-[#c6a15b]/45 hover:text-[#c6a15b] transition-colors"
                >
                  <span>Also available as smaller decants &amp; full 100ml pack</span>
                  <ArrowRight size={12} />
                </Link>
              )}
            </div>

            {/* Right: Olfactory Profile / Specifications */}
            <div className="w-full rounded-2xl border border-white/10 bg-[#151512] p-4 shadow-lg sm:p-5">
              <div className="border-b border-white/10 pb-3">
                <span className="mb-0.5 block text-[10px] uppercase tracking-wider text-[#8e8a82]">
                  Olfactory Profile
                </span>
                <h2 className="font-display text-base text-[#f4efe6] sm:text-lg">
                  Specifications &amp; Performance
                </h2>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
                <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#171715] p-2.5">
                  <div className="mb-1 flex items-center gap-1.5 text-[#8e8a82]">
                    <Crown size={13} className="shrink-0 text-[#c6a15b]" />
                    <span className="text-[10px] uppercase tracking-wide">Category</span>
                  </div>
                  <p className="font-medium text-[#f4efe6]">
                    {bottle.category || "Designer"}
                  </p>
                </div>

                <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#171715] p-2.5">
                  <div className="mb-1 flex items-center gap-1.5 text-[#8e8a82]">
                    <Flame size={13} className="shrink-0 text-[#c6a15b]" />
                    <span className="text-[10px] uppercase tracking-wide">Concentration</span>
                  </div>
                  <p className="font-medium text-[#f4efe6]">
                    {mergedForProfile.type || "Eau de Parfum"}
                  </p>
                </div>

                <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#171715] p-2.5">
                  <div className="mb-1 flex items-center gap-1.5 text-[#8e8a82]">
                    <SeasonIcon size={13} className="shrink-0 text-[#c6a15b]" />
                    <span className="text-[10px] uppercase tracking-wide">Season</span>
                  </div>
                  <p className="font-medium text-[#f4efe6]">
                    {mergedForProfile.weather || "All-Season"}
                  </p>
                </div>

                <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#171715] p-2.5">
                  <div className="mb-1 flex items-center gap-1.5 text-[#8e8a82]">
                    <Droplets size={13} className="shrink-0 text-[#c6a15b]" />
                    <span className="text-[10px] uppercase tracking-wide">Gender</span>
                  </div>
                  <p className="font-medium text-[#f4efe6]">{genderLabel}</p>
                </div>

                <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#171715] p-2.5">
                  <div className="mb-1 flex items-center gap-1.5 text-[#8e8a82]">
                    <Droplets size={13} className="shrink-0 text-[#c6a15b]" />
                    <span className="text-[10px] uppercase tracking-wide">Longevity</span>
                  </div>
                  <p className="font-medium text-[#f4efe6]">
                    {profile.longevity || "8 – 10 Hours"}
                  </p>
                </div>

                <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#171715] p-2.5">
                  <div className="mb-1 flex items-center gap-1.5 text-[#8e8a82]">
                    <Wind size={13} className="shrink-0 text-[#c6a15b]" />
                    <span className="text-[10px] uppercase tracking-wide">Projection</span>
                  </div>
                  <p className="font-medium text-[#c6a15b]">
                    {profile.projection || "Moderate"}
                  </p>
                </div>
              </div>

              {profile.vibe && (
                <div className="mt-2.5 rounded-2xl border border-[#c6a15b]/20 bg-[#c6a15b]/5 px-3 py-2 text-[11px] text-[#c5c1b9]">
                  <span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-[#c6a15b]">
                    Character:
                  </span>
                  <span className="italic">&ldquo;{profile.vibe}&rdquo;</span>
                </div>
              )}
            </div>
          </div>

          {/* Main Accords */}
          {profile.accords && profile.accords.length > 0 && (
            <MainAccords accords={profile.accords} />
          )}

          {/* Perfume Note Pyramid */}
          <PerfumePyramid
            topNotes={profile.topNotes}
            middleNotes={profile.middleNotes}
            baseNotes={profile.baseNotes}
            vibe={profile.vibe}
          />

          {/* When to Wear */}
          <WhenToWear
            whenToWear={profile.whenToWear}
            weather={mergedForProfile.weather}
          />
        </div>
      </div>
    </Container>
  );
}
