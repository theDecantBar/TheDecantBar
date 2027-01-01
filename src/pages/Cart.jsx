import { useEffect } from "react";
import { Link } from "react-router-dom";
import {
  Trash2,
  Plus,
  Minus,
  ArrowRight,
  ShoppingBag,
  ShieldCheck,
  Droplets,
  Check,
  Truck,
  XCircle,
  Heart,
} from "lucide-react";
import Container from "../components/ui/Container";
import { useCart } from "../context/CartContext";
import { useWishlist } from "../context/WishlistContext";
import { useOffers } from "../context/OffersContext";
import { getProducts } from "../services/api";
import {
  calculateShippingFee,
  calculateDiscount,
  calculateOrderTotal,
} from "../utils/shipping";
import { formatVariantLabel } from "../utils/variantUtils";

export default function Cart() {
  const {
    cartItems,
    cartCount,
    cartSubtotal,
    updateQuantity,
    removeFromCart,
    clearCart,
    validateCartInventory,
  } = useCart();
  const { offers } = useOffers();
  const { wishlistCount } = useWishlist();

  const freeShippingThreshold = Number(offers?.freeShippingThreshold ?? 499);
  const discountActive = Boolean(offers?.discountActive);
  const discountPercent = Number(offers?.discountPercent ?? 0);
  const discountThreshold = Number(offers?.discountMinSubtotal ?? 999);
  const discountAmount = calculateDiscount(cartSubtotal, offers);
  const shippingFee = calculateShippingFee(cartSubtotal, offers);
  const orderTotal = calculateOrderTotal(cartSubtotal, offers);

  // Cross-check items in bag against live database inventory on mount
  useEffect(() => {
    if (cartItems.length === 0) return;

    let isMounted = true;
    async function syncInventory() {
      try {
        const data = await getProducts({ maxAgeMs: 15_000 });
        if (isMounted && Array.isArray(data)) {
          validateCartInventory(data);
        }
      } catch (err) {
        console.error("Cart inventory sync error:", err);
      }
    }
    syncInventory();
    return () => {
      isMounted = false;
    };
  }, [cartItems.length, validateCartInventory]);

  const hasSoldOutItems = cartItems.some((item) => item.isSoldOut);

  if (cartItems.length === 0) {
    return (
      <Container className="py-24 sm:py-32">
        <div className="mx-auto max-w-lg text-center">
          <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full border border-white/10 bg-[#171715]">
            <ShoppingBag size={32} strokeWidth={1.2} className="text-[#c6a15b]" />
          </div>

          <p className="text-xs uppercase tracking-[0.25em] text-[#c6a15b]">
            Your Selection
          </p>

          <h1 className="mt-3 font-display text-4xl text-[#f4efe6] sm:text-5xl">
            Your Bag is Empty
          </h1>

          <p className="mt-4 text-sm text-[#8e8a82]">
            Discover the world's most compelling fragrances, thoughtfully decanted into 2ml, 5ml, and 10ml travel atomizers.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/products"
              className="rounded-2xl inline-flex items-center gap-3 border border-[#c6a15b] bg-[#c6a15b] px-8 py-3.5 text-xs font-semibold uppercase tracking-[0.2em] text-[#11110f] transition hover:bg-[#d8c08a]"
            >
              Explore Collection
              <ArrowRight size={15} />
            </Link>

            {wishlistCount > 0 && (
              <Link
                to="/wishlist"
                className="rounded-2xl inline-flex items-center gap-2 border border-white/15 bg-[#171715] px-6 py-3.5 text-xs font-semibold uppercase tracking-[0.18em] text-[#d8c08a] transition hover:border-[#c6a15b]"
              >
                <Heart size={14} className="fill-[#c6a15b] text-[#c6a15b]" />
                <span>Saved Wishlist ({wishlistCount})</span>
              </Link>
            )}
          </div>
        </div>
      </Container>
    );
  }

  return (
    <Container className="py-12 sm:py-20">
      {/* Page Header */}
      <div className="mb-10">
        <p className="text-xs uppercase tracking-[0.25em] text-[#c6a15b]">
          Review Order
        </p>
        <div className="mt-2 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <h1 className="font-display text-4xl text-[#f4efe6] sm:text-5xl">
            Shopping Bag ({cartCount} {cartCount === 1 ? "bottle" : "bottles"})
          </h1>
          <button
            type="button"
            onClick={clearCart}
            className="rounded-2xl text-xs uppercase tracking-wider text-[#8e8a82] hover:text-[#d8c08a] transition-colors self-start sm:self-auto cursor-pointer"
          >
            Clear All
          </button>
        </div>
      </div>

      {/* Main Grid: Items + Order Summary */}
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
        {/* Cart Items List */}
        <div className="lg:col-span-8">
          <div className="divide-y divide-white/10 border-y border-white/10">
            {cartItems.map((item) => (
              <div
                key={item.cartItemId}
                className="flex flex-col gap-5 py-6 sm:flex-row sm:items-center sm:justify-between"
              >
                {/* Product Info */}
                <div className="flex items-center gap-5">
                  <div className="rounded-2xl h-24 w-20 shrink-0 overflow-hidden border border-white/10 bg-[#1c1c18] flex items-center justify-center p-2">
                    {item.image_url ? (
                      <img
                        src={item.image_url}
                        alt={item.name}
                        className="h-full w-full object-contain"
                        loading="lazy"
                      />
                    ) : (
                      <span className="text-[10px] uppercase text-[#c6a15b]/50 tracking-wider">
                        Decant
                      </span>
                    )}
                  </div>

                  <div>
                    <p className="text-[10px] uppercase tracking-[0.2em] text-[#c6a15b]">
                      {item.category}
                    </p>
                    <Link
                      to={
                        item.itemType === "discovery_set" && item.discoverySetSlug
                          ? `/discovery-sets/${item.discoverySetSlug}`
                          : item.itemType === "partial_bottle"
                          ? "/partial-bottles"
                          : `/product/${item.productId}`
                      }
                      className="font-display text-xl text-[#f4efe6] hover:text-[#c6a15b] transition-colors"
                    >
                      {item.name}
                    </Link>
                    {item.itemType === "discovery_set" ? (
                      <div className="mt-1 text-xs text-[#8e8a82]">
                        <span className="text-[#c6a15b] font-medium">
                          Discovery Set · {item.selectedProducts?.length || item.size_ml} perfumes
                          {item.selectedSizeLabel ? ` · ${item.selectedSizeLabel} each` : ""}
                          {item.totalVolumeMl ? ` (${item.totalVolumeMl}ml total)` : ""}
                        </span>
                        {Array.isArray(item.selectedProducts) && item.selectedProducts.length > 0 && (
                          <p className="mt-0.5 text-[11px] text-[#a39e93] line-clamp-2">
                            {item.selectedProducts.map((p) => p.name).join(", ")}
                          </p>
                        )}
                      </div>
                    ) : item.itemType === "partial_bottle" ? (
                      <p className="mt-1 text-xs text-[#8e8a82]">
                        Partial Bottle ·{" "}
                        <span className="text-[#c6a15b] font-medium">
                          {item.remainingMl}ml / {item.totalMl}ml left
                        </span>
                        {item.boxIncluded ? " · With Box" : ""}
                      </p>
                    ) : (
                      <p className="mt-1 text-xs text-[#8e8a82]">
                        Variant: <span className="text-[#f4efe6] font-medium">{formatVariantLabel(item.size_ml, item.variant_type)}</span>
                      </p>
                    )}

                    {/* Low Stock Urgency Alert */}
                    {Number(item.maxStock ?? 99) > 0 &&
                      Number(item.maxStock ?? 99) <= 3 &&
                      !item.isSoldOut && (
                        <p className="mt-1.5 text-[11px] font-semibold text-amber-400/90 flex items-center gap-1.5">
                          <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
                          Only {item.maxStock} left in stock
                        </p>
                      )}

                    {/* Sold Out Notice */}
                    {item.isSoldOut && (
                      <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-[#b8845a]/40 bg-[#1a1612] px-2.5 py-1 text-[11px] font-semibold text-[#e6d6c2]">
                        <XCircle size={13} className="text-[#d49a6a] shrink-0" />
                        <span>Sold out — please remove to checkout</span>
                      </div>
                    )}

                    <p className="mt-2 text-sm text-[#f4efe6] sm:hidden">
                      ₹{item.price} each
                    </p>
                  </div>
                </div>

                {/* Quantity Controls & Line Total */}
                <div className="flex items-center justify-between sm:gap-8">
                  {/* Quantity Stepper */}
                  <div className="rounded-2xl flex items-center border border-white/15 bg-[#171715]">
                    <button
                      type="button"
                      aria-label="Decrease quantity"
                      onClick={() => updateQuantity(item.cartItemId, item.quantity - 1)}
                      className="rounded-2xl flex h-9 w-9 items-center justify-center text-[#c5c1b9] hover:text-[#c6a15b] transition-colors cursor-pointer"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="w-9 text-center text-xs font-semibold text-[#f4efe6]">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      aria-label="Increase quantity"
                      disabled={
                        item.quantity >= Number(item.maxStock ?? 99) ||
                        item.isSoldOut
                      }
                      onClick={() => updateQuantity(item.cartItemId, item.quantity + 1)}
                      className="rounded-2xl flex h-9 w-9 items-center justify-center text-[#c5c1b9] hover:text-[#c6a15b] transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      <Plus size={14} />
                    </button>
                  </div>

                  {/* Line Total */}
                  <div className="text-right min-w-[80px]">
                    <p className="font-medium text-[#f4efe6] text-base">
                      ₹{item.price * item.quantity}
                    </p>
                    <p className="hidden text-[11px] text-[#8e8a82] sm:block">
                      ₹{item.price} each
                    </p>
                  </div>

                  {/* Remove Button */}
                  <button
                    type="button"
                    aria-label="Remove item"
                    onClick={() => removeFromCart(item.cartItemId)}
                    className="rounded-2xl text-[#8e8a82] hover:text-[#d8c08a] transition-colors p-2 cursor-pointer"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Continue Shopping Link */}
          <div className="mt-8">
            <Link
              to="/products"
              className="inline-flex items-center gap-2 text-xs uppercase tracking-wider text-[#c6a15b] hover:text-[#d8c08a] transition-colors"
            >
              ← Continue Discovering Fragrances
            </Link>
          </div>
        </div>

        {/* Order Summary Sidebar */}
        <div className="lg:col-span-4">
          <div className="rounded-2xl sticky top-28 border border-white/10 bg-[#171715] p-6 sm:p-8">
            <h2 className="font-display text-2xl text-[#f4efe6]">
              Order Summary
            </h2>

            {/* Free Delivery & Offer Discount Incentive */}
            {cartSubtotal < freeShippingThreshold ? (
              <div className="rounded-2xl mt-4 border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                <div className="flex items-center gap-2">
                  <Truck size={15} className="text-[#c6a15b] shrink-0" />
                  <span>
                    Add <strong className="text-[#f4efe6]">₹{freeShippingThreshold - cartSubtotal}</strong> more to unlock <strong className="text-[#c6a15b]">FREE delivery</strong>
                    {discountActive && discountPercent > 0 ? ` (or ${discountPercent}% OFF at ₹${discountThreshold}+)` : ""}
                  </span>
                </div>
                <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full bg-[#c6a15b] transition-all duration-300"
                    style={{
                      width: `${Math.min(100, Math.round((cartSubtotal / Math.max(1, freeShippingThreshold)) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            ) : discountActive && discountPercent > 0 && cartSubtotal < discountThreshold ? (
              <div className="rounded-2xl mt-4 border border-[#c6a15b]/35 bg-[#c6a15b]/10 p-3 text-xs text-[#d8c08a]">
                <div className="flex items-center gap-2">
                  <Check size={14} className="text-[#c6a15b] shrink-0" strokeWidth={2.5} />
                  <span>
                    <strong className="text-[#f4efe6]">FREE delivery</strong> unlocked! Add{" "}
                    <strong className="text-[#f4efe6]">₹{discountThreshold - cartSubtotal}</strong> more for{" "}
                    <strong className="text-[#c6a15b]">{discountPercent}% OFF</strong>
                  </span>
                </div>
                <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full bg-[#c6a15b] transition-all duration-300"
                    style={{
                      width: `${Math.min(100, Math.round((cartSubtotal / Math.max(1, discountThreshold)) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            ) : discountAmount > 0 ? (
              <div className="rounded-2xl mt-4 border border-[#c6a15b]/40 bg-[#c6a15b]/15 p-2.5 text-xs text-[#d8c08a] flex items-center gap-2">
                <Check size={14} className="text-[#c6a15b] shrink-0" strokeWidth={2.5} />
                <span>
                  <strong className="text-[#f4efe6]">FREE delivery + {discountPercent}% OFF</strong> unlocked (−₹{discountAmount} saved)!
                </span>
              </div>
            ) : (
              <div className="rounded-2xl mt-4 border border-[#c6a15b]/35 bg-[#c6a15b]/10 p-2.5 text-xs text-[#d8c08a] flex items-center gap-2">
                <Check size={14} className="text-[#c6a15b] shrink-0" strokeWidth={2.5} />
                <span>You unlocked <strong className="text-[#f4efe6]">FREE delivery</strong> on this order!</span>
              </div>
            )}

            <div className="mt-6 divide-y divide-white/10 text-xs text-[#c5c1b9]">
              <div className="flex justify-between pb-4">
                <span>Subtotal ({cartCount} {cartCount === 1 ? "item" : "items"})</span>
                <span className="text-[#f4efe6] font-medium text-sm">₹{cartSubtotal}</span>
              </div>

              {discountAmount > 0 && (
                <div className="flex justify-between items-center py-4">
                  <span>{discountPercent}% Offer Discount (₹{discountThreshold}+)</span>
                  <span className="text-[#c6a15b] font-semibold">
                    −₹{discountAmount}
                  </span>
                </div>
              )}

              <div className="flex justify-between items-center py-4">
                <span>Standard Shipping</span>
                <span className={cartSubtotal >= freeShippingThreshold ? "text-[#c6a15b] font-semibold uppercase tracking-wider" : "text-[#f4efe6] font-medium"}>
                  {cartSubtotal >= freeShippingThreshold ? "FREE" : `₹${shippingFee}`}
                </span>
              </div>

              <div className="flex justify-between pt-5 text-sm sm:text-base font-semibold text-[#f4efe6]">
                <span>Total</span>
                <span className="font-display text-2xl text-[#c6a15b]">
                  ₹{orderTotal}
                </span>
              </div>
            </div>

            {/* Checkout Action Button */}
            <div className="mt-8">
              {hasSoldOutItems ? (
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled
                    className="rounded-2xl flex w-full items-center justify-center gap-2 border border-[#b8845a]/40 bg-[#1a1612] px-6 py-4 text-xs font-semibold uppercase tracking-wider text-[#e6d6c2] cursor-not-allowed"
                  >
                    <XCircle size={15} />
                    <span>Remove Sold Out Items to Proceed</span>
                  </button>
                  <p className="text-[11px] text-center text-[#8e8a82]">
                    Some items in your bag are no longer in stock. Please remove them to continue.
                  </p>
                </div>
              ) : (
                <Link
                  to="/checkout"
                  className="rounded-2xl flex w-full items-center justify-between gap-4 border border-[#c6a15b] bg-[#c6a15b] px-6 py-4 text-xs font-semibold uppercase tracking-widest text-[#11110f] transition hover:bg-[#d8c08a]"
                >
                  <span className="whitespace-nowrap">Proceed to Checkout</span>
                  <ArrowRight size={16} />
                </Link>
              )}
            </div>

            {/* Trust Badges */}
            <div className="mt-8 border-t border-white/10 pt-6 space-y-3 text-[11px] text-[#8e8a82]">
              <div className="flex items-center gap-2.5">
                <ShieldCheck size={16} className="text-[#c6a15b] shrink-0" />
                <span>100% Genuine, Handcrafted Decants</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Droplets size={16} className="text-[#c6a15b] shrink-0" />
                <span>Premium leak-proof glass atomizers</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Container>
  );
}

