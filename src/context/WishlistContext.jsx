import { createContext, useContext, useState, useEffect, useCallback } from "react";
import { useAuth } from "./AuthContext";
import { useCart } from "./CartContext";

const WishlistContext = createContext({
  wishlistItems: [],
  wishlistCount: 0,
  isWishlisted: () => false,
  toggleWishlist: () => false,
  removeFromWishlist: () => {},
  clearWishlist: () => {},
});

const GUEST_WISHLIST_KEY = "thedecantbar_wishlist_guest";
const USER_WISHLIST_PREFIX = "thedecantbar_wishlist_user_";

function getWishlistStorageKey(user) {
  if (user?.id) {
    return `${USER_WISHLIST_PREFIX}${user.id}`;
  }
  if (user?.email) {
    return `${USER_WISHLIST_PREFIX}${encodeURIComponent(user.email.toLowerCase().trim())}`;
  }
  return GUEST_WISHLIST_KEY;
}

function loadSavedWishlist(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function normalizeWishlistItem(product) {
  if (!product || product.id === undefined || product.id === null) return null;
  return {
    id: product.id,
    name: product.name || "Luxury Fragrance",
    brand: product.brand || "",
    category: product.category || "Fragrance",
    gender: product.gender || "M/W",
    weather: product.weather || "All Season",
    type: product.type || "EDP",
    image_url: product.image_url || "",
    variants: Array.isArray(product.variants) ? product.variants : [],
    average_rating: Number(product.average_rating ?? 0),
    review_count: Number(product.review_count ?? 0),
    addedAt: Date.now(),
  };
}

function mergeWishlists(userList = [], guestList = []) {
  if (!guestList.length) return userList;
  if (!userList.length) return guestList;
  const seen = new Set(userList.map((item) => String(item.id)));
  const merged = [...userList];
  guestList.forEach((item) => {
    if (!seen.has(String(item.id))) {
      seen.add(String(item.id));
      merged.push(item);
    }
  });
  return merged;
}

export function WishlistProvider({ children }) {
  const { user } = useAuth();
  const { showToast } = useCart();

  const [syncedUserId, setSyncedUserId] = useState(user?.id ?? null);
  const [wishlistItems, setWishlistItems] = useState(() =>
    loadSavedWishlist(getWishlistStorageKey(user))
  );

  const currentUserId = user?.id ?? null;
  if (currentUserId !== syncedUserId) {
    setSyncedUserId(currentUserId);
    if (currentUserId) {
      const guestItems = loadSavedWishlist(GUEST_WISHLIST_KEY);
      const userItems = loadSavedWishlist(getWishlistStorageKey(user));
      const merged = mergeWishlists(userItems, guestItems);
      try {
        localStorage.setItem(getWishlistStorageKey(user), JSON.stringify(merged));
        localStorage.removeItem(GUEST_WISHLIST_KEY);
      } catch {
        // Ignore storage quota errors silently
      }
      setWishlistItems(merged);
    } else {
      setWishlistItems([]);
    }
  }

  useEffect(() => {
    try {
      localStorage.setItem(getWishlistStorageKey(user), JSON.stringify(wishlistItems));
    } catch {
      // Ignore storage quota errors silently
    }
  }, [wishlistItems, user]);

  const isWishlisted = useCallback(
    (productId) =>
      wishlistItems.some((item) => String(item.id) === String(productId)),
    [wishlistItems]
  );

  const toggleWishlist = useCallback(
    (product) => {
      if (!product || product.id === undefined || product.id === null) return false;
      const exists = wishlistItems.some(
        (item) => String(item.id) === String(product.id)
      );

      if (exists) {
        setWishlistItems((prev) =>
          prev.filter((item) => String(item.id) !== String(product.id))
        );
        showToast?.(`Removed "${product.name}" from your wishlist.`, "info");
        return false;
      }

      const normalized = normalizeWishlistItem(product);
      if (!normalized) return false;
      setWishlistItems((prev) => [normalized, ...prev]);
      showToast?.(`Saved "${product.name}" to your wishlist.`, "success");
      return true;
    },
    [wishlistItems, showToast]
  );

  const removeFromWishlist = useCallback(
    (productId) => {
      setWishlistItems((prev) => {
        const target = prev.find((item) => String(item.id) === String(productId));
        if (target) {
          showToast?.(`Removed "${target.name}" from your wishlist.`, "info");
        }
        return prev.filter((item) => String(item.id) !== String(productId));
      });
    },
    [showToast]
  );

  const clearWishlist = useCallback(() => {
    setWishlistItems([]);
    showToast?.("Wishlist cleared.", "info");
  }, [showToast]);

  return (
    <WishlistContext.Provider
      value={{
        wishlistItems,
        wishlistCount: wishlistItems.length,
        isWishlisted,
        toggleWishlist,
        removeFromWishlist,
        clearWishlist,
      }}
    >
      {children}
    </WishlistContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useWishlist() {
  return useContext(WishlistContext);
}
