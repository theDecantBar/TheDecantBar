import { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import LuxuryToast from "../components/common/LuxuryToast";
import { useAuth } from "./AuthContext";
import { formatVariantLabel, normalizeVariantType } from "../utils/variantUtils";

const CartContext = createContext();

const GUEST_CART_KEY = "thedecantbar_cart_guest";
const USER_CART_PREFIX = "thedecantbar_cart_user_";
const LEGACY_CART_KEY = "thedecantbar_cart";

/**
 * Returns user-specific storage key so Account A and Account B
 * have completely isolated carts.
 */
const getCartStorageKey = (user) => {
  if (user?.id) {
    return `${USER_CART_PREFIX}${user.id}`;
  }
  if (user?.email) {
    return `${USER_CART_PREFIX}${encodeURIComponent(user.email.toLowerCase().trim())}`;
  }
  return GUEST_CART_KEY;
};

/**
 * Safely loads saved cart from localStorage with fallback to legacy key
 */
const loadSavedCart = (key) => {
  try {
    const saved = localStorage.getItem(key);
    if (saved) return JSON.parse(saved);

    // One-time fallback migration from legacy shared key for guests
    if (key === GUEST_CART_KEY) {
      const legacy = localStorage.getItem(LEGACY_CART_KEY);
      if (legacy) return JSON.parse(legacy);
    }
    return [];
  } catch (error) {
    console.error(`Failed to load cart from ${key}:`, error);
    return [];
  }
};

/**
 * Merges items added as a guest into the user's account cart on login
 */
const mergeCarts = (userCart = [], guestCart = []) => {
  if (!guestCart || guestCart.length === 0) return userCart || [];
  if (!userCart || userCart.length === 0) return guestCart || [];

  const merged = [...userCart];
  guestCart.forEach((guestItem) => {
    const existingIndex = merged.findIndex(
      (item) => item.cartItemId === guestItem.cartItemId
    );
    if (existingIndex > -1) {
      const max = Number(merged[existingIndex].maxStock ?? 99);
      merged[existingIndex] = {
        ...merged[existingIndex],
        quantity: Math.min(
          merged[existingIndex].quantity + guestItem.quantity,
          max
        ),
      };
    } else {
      merged.push(guestItem);
    }
  });
  return merged;
};

const syncCartItemsWithCatalog = (prevItems, catalogProducts) => {
  let changed = false;
  let adjustedCount = 0;

  const nextItems = prevItems.map((item) => {
    // Discovery sets and partial bottles are validated server-side against their own tables
    if (item.itemType === "discovery_set" || item.itemType === "partial_bottle") return item;

    const product = catalogProducts.find((p) => p.id === item.productId);
    if (!product) return item;

    const variant = product.variants?.find((v) => v.id === item.variantId);
    if (!variant) return item;

    const liveStock = Number(variant.stock ?? 0);
    const livePrice = Number(variant.price);
    const liveVariantType = normalizeVariantType(variant.variant_type);
    const isSoldOut = liveStock <= 0;

    let newQty = item.quantity;
    if (isSoldOut) {
      newQty = 0;
    } else if (newQty > liveStock) {
      newQty = liveStock;
      adjustedCount++;
    }

    if (
      item.maxStock !== liveStock ||
      item.isSoldOut !== isSoldOut ||
      item.quantity !== newQty ||
      item.price !== livePrice ||
      item.variant_type !== liveVariantType ||
      String(item.size_ml) !== String(variant.size_ml)
    ) {
      changed = true;
      return {
        ...item,
        size_ml: variant.size_ml,
        variant_type: liveVariantType,
        price: livePrice,
        maxStock: liveStock,
        isSoldOut,
        quantity: newQty,
      };
    }
    return item;
  });

  return { changed, adjustedCount, nextItems };
};

export function CartProvider({ children }) {
  const authContext = useAuth();
  const user = authContext?.user ?? null;

  const [cartItems, setCartItems] = useState(() => {
    const initialKey = getCartStorageKey(user);
    return loadSavedCart(initialKey);
  });

  const previousUserRef = useRef(user?.id ?? null);
  const isInitialMount = useRef(true);
  const cartItemsRef = useRef(cartItems);

  useEffect(() => {
    cartItemsRef.current = cartItems;
  }, [cartItems]);

  const [toasts, setToasts] = useState([]);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((message, type = "info") => {
    if (!message) return;
    const id = `${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
    const newToast = { id, message, type };

    setToasts((prev) => [...prev.slice(-3), newToast]); // keep max 4 toasts

    // Auto-dismiss after 3.8 seconds
    setTimeout(() => {
      dismissToast(id);
    }, 3800);
  }, [dismissToast]);

  // Synchronize cart across authentication state changes (Guest -> Login -> Logout -> Other Account)
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      previousUserRef.current = user?.id ?? null;
      return;
    }

    const currentUserId = user?.id ?? null;
    const prevUserId = previousUserRef.current;

    if (currentUserId === prevUserId) return;

    if (currentUserId) {
      // User just logged in: merge any items they picked as a guest into their account cart
      const guestItems = loadSavedCart(GUEST_CART_KEY);
      const userItems = loadSavedCart(getCartStorageKey(user));
      const merged = mergeCarts(userItems, guestItems);

      try {
        localStorage.setItem(getCartStorageKey(user), JSON.stringify(merged));
        localStorage.removeItem(GUEST_CART_KEY);
        localStorage.removeItem(LEGACY_CART_KEY);
      } catch {
        // Ignore storage errors
      }

      Promise.resolve().then(() => setCartItems(merged));
    } else {
      // User logged out: active cart clears to empty guest cart so Account B never sees Account A's items
      Promise.resolve().then(() => setCartItems([]));
    }

    previousUserRef.current = currentUserId;
  }, [user]);

  // Save to current user's localStorage whenever cart changes
  useEffect(() => {
    const key = getCartStorageKey(user);
    try {
      localStorage.setItem(key, JSON.stringify(cartItems));
    } catch (error) {
      console.error("Failed to save cart to localStorage:", error);
    }
  }, [cartItems, user]);

  /**
   * Add a product with its selected variant (size) to the cart.
   * If the exact same product and size already exists in the cart, increases its quantity.
   */
  const addToCart = (product, selectedVariant, quantity = 1) => {
    if (!product || !selectedVariant) return false;

    // Issue #4: Default missing stock strictly to 0, never 10
    const variantType = normalizeVariantType(selectedVariant.variant_type);
    const variantLabel = formatVariantLabel(selectedVariant.size_ml, variantType);
    const availableStock = Number(selectedVariant.stock ?? 0);
    if (availableStock <= 0) {
      showToast(
        `"${product.name} (${variantLabel})" is currently sold out. Click 'Notify Me' on the product page to be alerted on restock.`,
        "warning"
      );
      return false;
    }

    const cartItemId = `${product.id}-${selectedVariant.id}`;
    const prevItems = cartItemsRef.current;
    const existingIndex = prevItems.findIndex((item) => item.cartItemId === cartItemId);
    let nextItems;
    let toastMessage;
    let toastType = "success";

    if (existingIndex > -1) {
      nextItems = [...prevItems];
      const currentQty = nextItems[existingIndex].quantity;
      const newQty = currentQty + quantity;

      if (newQty > availableStock) {
        toastMessage = `Only ${availableStock} unit(s) of ${product.name} (${variantLabel}) available in stock.`;
        toastType = "warning";
        nextItems[existingIndex] = {
          ...nextItems[existingIndex],
          quantity: availableStock,
          maxStock: availableStock,
          variant_type: variantType,
        };
      } else {
        toastMessage = `Added ${quantity}x ${product.name} (${variantLabel}) to your bag.`;
        nextItems[existingIndex] = {
          ...nextItems[existingIndex],
          quantity: newQty,
          maxStock: availableStock,
          variant_type: variantType,
        };
      }
    } else {
      const initialQty = Math.min(quantity, availableStock);
      toastMessage = `Added ${initialQty}x ${product.name} (${variantLabel}) to your bag.`;
      nextItems = [
        ...prevItems,
        {
          cartItemId,
          productId: product.id,
          variantId: selectedVariant.id,
          name: product.name,
          category: product.category || "Fragrance",
          image_url: product.image_url || "",
          size_ml: selectedVariant.size_ml,
          variant_type: variantType,
          price: Number(selectedVariant.price),
          quantity: initialQty,
          maxStock: availableStock,
        },
      ];
    }

    cartItemsRef.current = nextItems;
    setCartItems(nextItems);
    showToast(toastMessage, toastType);

    return true;
  };

  /**
   * Add a configured Discovery Set (with optional dynamic size variant & volume) to the cart.
   */
  const addDiscoverySetToCart = (
    setData,
    selectedProducts = [],
    quantityOption = "",
    configuredPrice = 0,
    meta = {}
  ) => {
    if (!setData?.id || !Array.isArray(selectedProducts) || selectedProducts.length === 0) {
      return false;
    }
    const priceNum = Number(configuredPrice);
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      showToast(`Pricing is not configured for "${setData.name}".`, "warning");
      return false;
    }

    const {
      optionId = null,
      optionLabel = null,
      sizeId = null,
      selectedSizeMl = null,
      selectedSizeLabel = null,
      totalVolumeMl = null,
    } = meta || {};

    const sortedIds = selectedProducts
      .map((p) => Number(p.id))
      .filter((n) => Number.isInteger(n) && n > 0)
      .sort((a, b) => a - b);
    const optKey = String(quantityOption || sortedIds.length).toLowerCase();
    const sizeKey = selectedSizeMl !== null ? String(selectedSizeMl) : "default";
    const cartItemId = `dset-${setData.id}-${optKey}-${sizeKey}-${sortedIds.join("_")}`;
    const displayOpt = optionLabel || (optKey === "all" ? `All ${sortedIds.length}` : `Pick ${optKey}`);
    const displaySize = selectedSizeLabel ? ` · ${selectedSizeLabel} each` : "";

    const prevItems = cartItemsRef.current;
    const existingIndex = prevItems.findIndex((i) => i.cartItemId === cartItemId);
    let nextItems;
    let toastMessage;

    if (existingIndex > -1) {
      nextItems = [...prevItems];
      nextItems[existingIndex] = {
        ...nextItems[existingIndex],
        quantity: nextItems[existingIndex].quantity + 1,
      };
      toastMessage = `Added another ${setData.name} (${displayOpt}${displaySize}) to your bag.`;
    } else {
      toastMessage = `Added ${setData.name} (${displayOpt}${displaySize}) to your bag.`;
      nextItems = [
        ...prevItems,
        {
          cartItemId,
          itemType: "discovery_set",
          discoverySetId: setData.id,
          discoverySetSlug: setData.slug,
          optionId,
          sizeId,
          selectedSizeMl,
          selectedSizeLabel,
          totalVolumeMl,
          name: `${setData.name} (${displayOpt}${displaySize})`,
          category: "Discovery Set",
          image_url: setData.cover_image || selectedProducts[0]?.image_url || "",
          size_ml: sortedIds.length,
          variant_type: "discovery_set",
          quantityOption: optKey,
          selectedProductIds: sortedIds,
          selectedProducts: selectedProducts.map((p) => ({
            id: p.id,
            name: p.name,
            brand: p.brand || null,
            size_ml: selectedSizeMl,
          })),
          price: priceNum,
          quantity: 1,
          maxStock: 99,
        },
      ];
    }

    cartItemsRef.current = nextItems;
    setCartItems(nextItems);
    showToast(toastMessage, "success");

    return true;
  };

  /**
   * Add a Partial / Leftover Bottle to the cart, respecting its available stock.
   */
  const addPartialBottleToCart = (bottle, requestedQuantity = 1) => {
    if (!bottle?.id) return false;
    const availableStock = Number(bottle.stock ?? 0);
    if (availableStock <= 0) {
      showToast(`"${bottle.name}" is sold out.`, "warning");
      return false;
    }
    const qtyToAdd = Math.max(1, Math.floor(Number(requestedQuantity || 1)));

    const cartItemId = `pbot-${bottle.id}`;
    const prevItems = cartItemsRef.current;
    const existingIndex = prevItems.findIndex((i) => i.cartItemId === cartItemId);
    const rem = Number(bottle.remainingMl ?? bottle.remaining_ml ?? 0);
    const tot = Number(bottle.totalMl ?? bottle.total_ml ?? 100);
    const label = `${bottle.name} (${rem}ml / ${tot}ml Partial)`;

    let nextItems;
    let toastMessage;
    let toastType = "success";

    if (existingIndex > -1) {
      const existing = prevItems[existingIndex];
      const nextQty = existing.quantity + qtyToAdd;
      if (nextQty > availableStock) {
        showToast(
          `Only ${availableStock} ${availableStock === 1 ? "bottle" : "bottles"} of ${label} available.`,
          "warning"
        );
        return false;
      }
      nextItems = [...prevItems];
      nextItems[existingIndex] = {
        ...existing,
        quantity: nextQty,
        maxStock: availableStock,
      };
      toastMessage = `Added ${label} to your bag.`;
    } else {
      const initialQty = Math.min(qtyToAdd, availableStock);
      toastMessage = `Added ${label} to your bag.`;
      nextItems = [
        ...prevItems,
        {
          cartItemId,
          itemType: "partial_bottle",
          partialBottleId: bottle.id,
          name: label,
          brand: bottle.brand || "",
          category: bottle.category || "Partial Bottle",
          image_url: bottle.imageUrl || bottle.image_url || "",
          size_ml: rem,
          remainingMl: rem,
          totalMl: tot,
          boxIncluded: Boolean(bottle.boxIncluded ?? bottle.box_included),
          variant_type: "partial_bottle",
          price: Number(bottle.price),
          quantity: initialQty,
          maxStock: availableStock,
        },
      ];
    }

    cartItemsRef.current = nextItems;
    setCartItems(nextItems);
    showToast(toastMessage, toastType);
    return true;
  };

  /**
   * Update quantity of a specific cart item, capping at available maxStock
   */
  const updateQuantity = (cartItemId, newQuantity) => {
    if (newQuantity <= 0) {
      removeFromCart(cartItemId);
      return;
    }

    setCartItems((prevItems) =>
      prevItems.map((item) => {
        if (item.cartItemId !== cartItemId) return item;

        const max = Number(item.maxStock ?? 99);
        if (newQuantity > max) {
          showToast(
            `Maximum available stock reached (${max} bottle${max === 1 ? "" : "s"}).`,
            "warning"
          );
          return { ...item, quantity: max };
        }

        return { ...item, quantity: newQuantity };
      })
    );
  };

  /**
   * Validate and sync cart items against live catalog products
   */
  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const validateCartInventory = useCallback((catalogProducts) => {
    if (!Array.isArray(catalogProducts) || catalogProducts.length === 0) return;

    const { changed, adjustedCount, nextItems } = syncCartItemsWithCatalog(
      cartItemsRef.current,
      catalogProducts
    );

    if (changed) {
      setCartItems(nextItems);
    }

    if (adjustedCount > 0) {
      showToast(
        "Some item quantities in your bag were adjusted to match current available stock.",
        "warning"
      );
    }
  }, [showToast]);

  /**
   * Remove an item from the cart
   */
  const removeFromCart = (cartItemId) => {
    setCartItems((prevItems) => prevItems.filter((item) => item.cartItemId !== cartItemId));
  };

  /**
   * Clear the entire cart
   */
  const clearCart = useCallback(() => {
    setCartItems([]);
    const key = getCartStorageKey(user);
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  }, [user]);

  // Total quantity of all items in cart (excluding any marked sold out)
  const cartCount = cartItems.reduce(
    (total, item) => total + (item.isSoldOut ? 0 : item.quantity),
    0
  );

  // Total price in INR (excluding sold out items)
  const cartSubtotal = cartItems.reduce(
    (total, item) => total + (item.isSoldOut ? 0 : item.price * item.quantity),
    0
  );

  return (
    <CartContext.Provider
      value={{
        cartItems,
        cartCount,
        cartSubtotal,
        addToCart,
        addDiscoverySetToCart,
        addPartialBottleToCart,
        updateQuantity,
        removeFromCart,
        clearCart,
        showToast,
        validateCartInventory,
      }}
    >
      {children}
      <LuxuryToast toasts={toasts} onDismiss={dismissToast} />
    </CartContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return context;
}
