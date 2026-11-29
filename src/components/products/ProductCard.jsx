import { useState, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus, Minus, Bell, Star, Check, ShoppingBag } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useCart } from "../../context/CartContext";
import { useWishlist } from "../../context/WishlistContext";
import { SquashAddButton, WishlistButton } from "../common/MotionButtons";
import ProductImage from "../common/ProductImage";

function ProductCard({ product }) {
  const shouldReduceMotion = useReducedMotion();
  const navigate = useNavigate();

  const { cartItems, addToCart, updateQuantity } = useCart();
  const { isWishlisted, toggleWishlist } = useWishlist();
  const wishlisted = isWishlisted(product.id);
  const [justAdded, setJustAdded] = useState(false);

  const [selectedVariantId, setSelectedVariantId] = useState(
    () => product.variants?.[0]?.id ?? null
  );

  const selectedVariant =
    product.variants?.find((v) => v.id === selectedVariantId) ??
    product.variants?.[0] ??
    null;

  const isSoldOut = selectedVariant
    ? Number(selectedVariant.stock ?? 0) <= 0
    : false;

  const allSoldOut =
    product.variants?.length > 0 &&
    product.variants.every((v) => Number(v.stock ?? 0) <= 0);

  const cartItemId = selectedVariant
    ? `${product.id}-${selectedVariant.id}`
    : null;

  const cartItem = cartItems.find(
    (item) => item.cartItemId === cartItemId
  );

  const itemQuantity = cartItem ? cartItem.quantity : 0;

  const handleProductClick = useCallback(
    (event) => {
      if (event?.metaKey || event?.ctrlKey || event?.shiftKey) {
        return;
      }
      if (event?.preventDefault) {
        event.preventDefault();
      }
      navigate(`/product/${product.id}`);
    },
    [navigate, product.id]
  );

  const handleCardClick = (event) => {
    if (
      event.target.closest(
        "button, a, input, select, textarea, [data-interactive='true']"
      )
    ) {
      return;
    }

    if (event.metaKey || event.ctrlKey || event.shiftKey) {
      window.open(`/product/${product.id}`, "_blank");
      return;
    }

    handleProductClick(event);
  };

  const handleAddToCart = (event) => {
    event?.preventDefault();
    event?.stopPropagation();
    if (!selectedVariant || isSoldOut) return;

    const added = addToCart(product, selectedVariant, 1);
    if (added) {
      setJustAdded(true);
      setTimeout(() => setJustAdded(false), 950);
    }
  };

  const handleIncreaseQuantity = (event) => {
    event?.preventDefault();
    event?.stopPropagation();
    if (!selectedVariant || isSoldOut) return;

    const added = addToCart(product, selectedVariant, 1);
    if (added) {
      setJustAdded(true);
      setTimeout(() => setJustAdded(false), 650);
    }
  };

  const handleDecreaseQuantity = (event) => {
    event?.preventDefault();
    event?.stopPropagation();
    if (!cartItemId || itemQuantity <= 0) return;

    updateQuantity(cartItemId, itemQuantity - 1);
  };

  const currentPrice = selectedVariant
    ? selectedVariant.price
    : product.variants?.[0]?.price ?? product.price ?? 0;

  const brandLabel = (
    product.brand ||
    product.category ||
    "Fragrance"
  ).toUpperCase();

  const genderLabel =
    product.gender === "M/W"
      ? "Unisex"
      : product.gender === "M"
      ? "Men"
      : product.gender === "W"
      ? "Women"
      : product.gender || "Unisex";

  const weatherLabel = product.weather || "All Season";
  const typeLabel = product.type || "EDP";

  const reviewCount = Number(product.review_count ?? 0);
  const averageRating = Number(product.average_rating ?? 0);

  return (
    <motion.div
      initial={
        shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 14 }
      }
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-25px" }}
      transition={{ duration: 0.4, ease: "easeOut" }}
      onClick={handleCardClick}
      className="group relative flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#141412] transition-colors duration-300 hover:border-[#c6a15b]/45"
    >
      {/* Compact Square Image Area */}
      <div className="relative border-b border-white/[0.06] bg-[#181816]">
        <ProductImage
          src={product.image_url}
          alt={product.name}
          aspectRatio="aspect-[1/0.92]"
          paddingClassName="p-2.5 sm:p-3"
          containerClassName="bg-[#181816]"
          imageClassName="rounded-xl transition-transform duration-500 group-hover:scale-[1.03]"
          loading="lazy"
        >
          {/* Left Badge: Sold Out or Low Stock */}
          {(isSoldOut || allSoldOut) ? (
            <div className="absolute left-2.5 top-2.5 z-10 rounded-full border border-white/20 bg-[#141412]/90 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#c5c1b9] backdrop-blur-sm">
              Sold Out
            </div>
          ) : selectedVariant &&
            Number(selectedVariant.stock ?? 0) > 0 &&
            Number(selectedVariant.stock ?? 0) <= 3 ? (
            <div className="absolute left-2.5 top-2.5 z-10 rounded-full border border-amber-400/25 bg-[#141412]/90 px-2 py-0.5 text-[9px] font-semibold text-amber-400 backdrop-blur-sm">
              {selectedVariant.stock} left
            </div>
          ) : null}

          {/* Top-Right Wishlist Button */}
          <div
            className="absolute right-2.5 top-2.5 z-10"
            data-interactive="true"
            onClick={(e) => e.stopPropagation()}
          >
            <WishlistButton
              active={wishlisted}
              onToggle={() => toggleWishlist(product)}
              label={product.name}
              size="sm"
            />
          </div>
        </ProductImage>
      </div>

      {/* Compact Editorial Body */}
      <div className="flex flex-1 flex-col p-3.5 sm:p-4">
        {/* Eyebrow: Brand + Inline Rating */}
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-[10px] font-semibold uppercase tracking-[0.18em] text-[#c6a15b]">
            {brandLabel}
          </p>

          {reviewCount > 0 && (
            <div
              className="flex shrink-0 items-center gap-1 text-[11px] text-[#f4efe6]"
              aria-label={`${averageRating.toFixed(1)} out of 5 based on ${reviewCount} reviews`}
            >
              <Star size={11} className="fill-[#c6a15b] text-[#c6a15b]" />
              <span className="font-sans font-semibold">{averageRating.toFixed(1)}</span>
              <span className="text-[10px] text-[#8e8a82]">({reviewCount})</span>
            </div>
          )}
        </div>

        {/* Product Name */}
        <Link
          to={`/product/${product.id}`}
          onClick={handleProductClick}
          aria-label={`View ${product.name} details`}
          className="mt-1 block rounded focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#c6a15b]"
        >
          <h2 className="font-display text-[17px] sm:text-[18px] leading-snug text-[#f4efe6] line-clamp-1 transition-colors group-hover:text-[#c6a15b]">
            {product.name}
          </h2>
        </Link>

        {/* Single-line Descriptor */}
        <p className="mt-0.5 text-[11px] text-[#8e8a82] truncate">
          {genderLabel} · {weatherLabel} · {typeLabel}
        </p>

        {/* Compact Rectangular Size Options */}
        <div
          className="mt-3 flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Select decant size"
          data-interactive="true"
          onClick={(e) => e.stopPropagation()}
        >
          {product.variants?.map((variant) => {
            const isSelected = selectedVariant?.id === variant.id;
            const variantSoldOut = Number(variant.stock ?? 0) <= 0;

            return (
              <button
                key={variant.id}
                type="button"
                disabled={variantSoldOut}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedVariantId(variant.id);
                }}
                className={`h-6.5 px-2 rounded-md border font-sans text-[11px] tracking-wide transition cursor-pointer ${
                  isSelected
                    ? "border-[#c6a15b] bg-[#c6a15b]/15 font-semibold text-[#f4efe6]"
                    : variantSoldOut
                    ? "border-white/5 text-neutral-600 line-through cursor-not-allowed"
                    : "border-white/12 text-[#a6a095] hover:border-white/30 hover:text-[#f4efe6]"
                }`}
              >
                {variant.size_ml}ml
              </button>
            );
          })}
        </div>

        {/* Price + Compact Add to Bag Row */}
        <div
          className="mt-auto pt-3.5 flex items-center justify-between gap-2 border-t border-white/[0.06] mt-3.5"
          data-interactive="true"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-baseline gap-1.5">
            <span className="font-sans text-lg font-bold tracking-tight text-[#f4efe6]">
              ₹{currentPrice}
            </span>
            {selectedVariant && (
              <span className="font-sans text-[10px] uppercase tracking-wider text-[#8e8a82]">
                / {selectedVariant.size_ml}ml
              </span>
            )}
          </div>

          <div className="shrink-0">
            {isSoldOut ? (
              <button
                type="button"
                onClick={handleProductClick}
                aria-label={`Sold out. View ${product.name}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-white/15 px-3 text-[10px] font-semibold uppercase tracking-wider text-[#c5c1b9] transition hover:border-[#c6a15b] hover:text-[#c6a15b] cursor-pointer"
              >
                <Bell size={12} />
                <span>Notify</span>
              </button>
            ) : itemQuantity > 0 ? (
              <div className="flex h-8 items-center gap-1 rounded-xl border border-[#c6a15b] bg-[#1a1916] px-1">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={handleDecreaseQuantity}
                  className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg text-[#d8b570] transition hover:bg-[#d8b570] hover:text-[#14120c]"
                >
                  <Minus size={12} strokeWidth={2.2} />
                </button>

                <span className="min-w-4 text-center font-sans text-xs font-semibold text-[#f4efe6]">
                  {itemQuantity}
                </span>

                <SquashAddButton
                  aria-label="Increase quantity"
                  onClick={handleIncreaseQuantity}
                  feedbackActive={justAdded}
                  disabled={itemQuantity >= Number(selectedVariant?.stock ?? 0)}
                  className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg bg-[#d8b570] text-[#14120c] transition-colors hover:bg-[#e4c480] disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {justAdded ? (
                    <Check size={12} strokeWidth={2.5} />
                  ) : (
                    <Plus size={12} strokeWidth={2.2} />
                  )}
                </SquashAddButton>
              </div>
            ) : (
              <SquashAddButton
                aria-label={`Add ${product.name} to bag`}
                onClick={handleAddToCart}
                feedbackActive={justAdded}
                disabled={!selectedVariant}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-[#d8b570] hover:bg-[#e4c480] px-3.5 font-sans text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#14120c] transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
              >
                {justAdded ? (
                  <>
                    <Check size={13} strokeWidth={2.5} />
                    <span>Added</span>
                  </>
                ) : (
                  <>
                    <ShoppingBag size={12} strokeWidth={2.2} />
                    <span>Add</span>
                  </>
                )}
              </SquashAddButton>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

export default ProductCard;
