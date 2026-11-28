
import { useState, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus, Minus, Bell, Star, Check } from "lucide-react";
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
      if (
        event?.metaKey ||
        event?.ctrlKey ||
        event?.shiftKey
      ) {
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

  const sizeHeading = selectedVariant
    ? `${selectedVariant.size_ml}ML DECANT`
    : "DECANT";

  // Product-specific rating information
  const reviewCount = Number(product.review_count ?? 0);
  const averageRating = Number(product.average_rating ?? 0);

  return (
    <>
      <motion.div
        initial={
          shouldReduceMotion
            ? { opacity: 1 }
            : { opacity: 0, y: 16 }
        }
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-30px" }}
        transition={{ duration: 0.45, ease: "easeOut" }}
        onClick={handleCardClick}
        className="group relative flex h-full cursor-pointer flex-col rounded-[26px] border border-white/[0.08] bg-[#121210] p-3.5 sm:p-4 transition-all duration-300 hover:-translate-y-1 hover:border-[#c6a15b]/40 hover:shadow-xl hover:shadow-black/60"
      >
        {/* Product Image Container */}
        <div className="block overflow-hidden rounded-[18px]">
          <ProductImage
            src={product.image_url}
            alt={product.name}
            aspectRatio="aspect-square"
            paddingClassName="p-2 sm:p-2.5"
            containerClassName="rounded-[18px] bg-[#181816] border border-white/[0.04]"
            imageClassName="rounded-[14px] transition-transform duration-500 group-hover:scale-[1.03]"
            loading="lazy"
          >
            {(isSoldOut || allSoldOut) && (
              <div className="absolute left-2.5 top-2.5 z-10 rounded-full border border-white/20 bg-[#141412]/90 px-2.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#c5c1b9] backdrop-blur-sm">
                Sold Out
              </div>
            )}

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

        {/* Product Information */}
        <div className="flex flex-1 flex-col pt-3.5">
          {/* Brand */}
          <p className="text-[10px] sm:text-[11px] font-semibold tracking-[0.2em] uppercase text-[#c6a15b]">
            {brandLabel}
          </p>

          {/* Product Name */}
          <Link
            to={`/product/${product.id}`}
            onClick={handleProductClick}
            aria-label={`View ${product.name} details`}
            className="mt-1 block rounded-lg focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#c6a15b]"
          >
            <h2 className="font-display text-[18px] sm:text-[20px] font-normal leading-[1.25] text-[#f4efe6] line-clamp-2 min-h-[46px] sm:min-h-[50px] transition-colors group-hover:text-[#c6a15b]">
              {product.name}
            </h2>
          </Link>

          {/* Metadata Row */}
          <div className="mt-1 flex items-center gap-1.5 text-xs text-neutral-400">
            <span>{genderLabel}</span>
            <span className="text-neutral-600">·</span>
            <span>{weatherLabel}</span>
            <span className="text-neutral-600">·</span>
            <span>{typeLabel}</span>
          </div>

          {/* Product Rating */}
          <div
            className="mt-2 flex min-h-[18px] items-center gap-1.5"
            aria-label={
              reviewCount > 0
                ? `${averageRating.toFixed(1)} out of 5, based on ${reviewCount} reviews`
                : "No reviews yet"
            }
          >
            {reviewCount > 0 ? (
              <>
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star
                      key={star}
                      size={12}
                      strokeWidth={1.5}
                      className={
                        star <= Math.round(averageRating)
                          ? "fill-[#d8b570] text-[#d8b570]"
                          : "text-neutral-600"
                      }
                    />
                  ))}
                </div>

                <span className="text-xs font-semibold text-[#f4efe6]">
                  {averageRating.toFixed(1)}
                </span>

                <span className="text-[11px] text-neutral-500">
                  ({reviewCount}{" "}
                  {reviewCount === 1 ? "review" : "reviews"})
                </span>
              </>
            ) : (
              <span className="text-[11px] text-neutral-500">
                Be the first to review
              </span>
            )}
          </div>

          {/* Subtle Divider */}
          <div className="my-3 w-full border-t border-white/[0.07]" />

          {/* Selected Size Label & Price */}
          <div className="mb-3 flex items-baseline justify-between">
            <div>
              <p className="text-[10px] sm:text-[11px] font-medium uppercase tracking-[0.15em] text-neutral-400">
                {sizeHeading}
              </p>

              <p className="mt-0.5 text-xl sm:text-2xl font-bold tracking-tight text-[#f4efe6]">
                ₹{currentPrice}
              </p>
            </div>

            {selectedVariant &&
              Number(selectedVariant.stock ?? 0) > 0 &&
              Number(selectedVariant.stock ?? 0) <= 3 && (
                <span className="text-[10px] font-semibold text-amber-400 bg-amber-400/10 border border-amber-400/25 px-2 py-0.5 rounded-full">
                  Only {selectedVariant.stock} left
                </span>
              )}
          </div>

          {/* Size Selectors & Add Button Row */}
          <div
            className="mt-auto flex items-center justify-between gap-2 pt-1"
            data-interactive="true"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Size Selector Pills */}
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Select decant size"
            >
              {product.variants?.map((variant) => {
                const isSelected =
                  selectedVariant?.id === variant.id;

                const variantSoldOut =
                  Number(variant.stock ?? 0) <= 0;

                return (
                  <button
                    key={variant.id}
                    type="button"
                    disabled={variantSoldOut}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedVariantId(variant.id);
                    }}
                    className={`flex h-8 min-w-[38px] cursor-pointer items-center justify-center rounded-full px-2.5 text-xs transition ${
                      isSelected
                        ? "bg-[#d8b570] font-semibold text-[#14120c] shadow-sm"
                        : variantSoldOut
                        ? "cursor-not-allowed border border-white/5 bg-white/[0.02] text-neutral-600 line-through"
                        : "border border-white/10 bg-[#181816] font-normal text-neutral-300 hover:border-white/25 hover:text-white"
                    }`}
                  >
                    {variant.size_ml}ml
                  </button>
                );
              })}
            </div>

            {/* Add to Bag / Quantity Control */}
            <div className="shrink-0">
              {isSoldOut ? (
                <button
                  type="button"
                  onClick={handleProductClick}
                  aria-label={`Sold out. View ${product.name}`}
                  title="Sold out — view product"
                  className="flex h-10 w-10 sm:h-11 sm:w-11 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-[#171715] text-[#c5c1b9] transition hover:border-[#c6a15b] hover:bg-[#c6a15b] hover:text-[#11110f]"
                >
                  <Bell size={17} strokeWidth={1.5} />
                </button>
              ) : itemQuantity > 0 ? (
                <div className="flex h-10 sm:h-11 items-center gap-1 rounded-full border border-[#d8b570] bg-[#1a1916] px-1">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={handleDecreaseQuantity}
                    className="flex h-7 w-7 sm:h-8 sm:w-8 cursor-pointer items-center justify-center rounded-full text-[#d8b570] transition hover:bg-[#d8b570] hover:text-[#14120c]"
                  >
                    <Minus size={13} strokeWidth={2.2} />
                  </button>

                  <span className="min-w-5 text-center text-xs font-semibold text-[#f4efe6]">
                    {itemQuantity}
                  </span>

                  <SquashAddButton
                    aria-label="Increase quantity"
                    onClick={handleIncreaseQuantity}
                    feedbackActive={justAdded}
                    disabled={
                      itemQuantity >= Number(selectedVariant?.stock ?? 0)
                    }
                    className="flex h-7 w-7 sm:h-8 sm:w-8 cursor-pointer items-center justify-center rounded-full bg-[#d8b570] text-[#14120c] transition-colors hover:bg-[#e4c480] disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {justAdded ? (
                      <Check size={13} strokeWidth={2.5} />
                    ) : (
                      <Plus size={13} strokeWidth={2.2} />
                    )}
                  </SquashAddButton>
                </div>
              ) : (
                <SquashAddButton
                  aria-label={`Add ${product.name} to bag`}
                  title="Add to bag"
                  onClick={handleAddToCart}
                  feedbackActive={justAdded}
                  disabled={!selectedVariant}
                  className="flex h-10 w-10 sm:h-11 sm:w-11 cursor-pointer items-center justify-center rounded-full bg-[#d8b570] text-[#14120c] transition-colors duration-200 hover:bg-[#e4c480] shadow-md shadow-[#d8b570]/15 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {justAdded ? (
                    <Check size={18} strokeWidth={2.5} />
                  ) : (
                    <Plus size={19} strokeWidth={2.2} />
                  )}
                </SquashAddButton>
              )}
            </div>
          </div>
        </div>
      </motion.div>
    </>
  );
}

export default ProductCard;
