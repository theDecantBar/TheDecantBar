const API_BASE_URL = import.meta.env.VITE_API_URL || "/api";
const DEFAULT_PRODUCTS_CACHE_TTL_MS = 60_000;

const productsCache = new Map();
const inFlightRequests = new Map();

export async function getFragranceNotes() {
  const response = await fetch(`${API_BASE_URL}/products/notes`, { cache: "no-store" });
  if (!response.ok) throw new Error("Could not load fragrance notes");
  const notes = await response.json();
  if (!Array.isArray(notes)) throw new Error("Unexpected fragrance notes response");
  return notes;
}

function buildProductsQuery({ search, category, gender, weather } = {}) {
  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (category) params.set("category", category);
  if (gender) params.set("gender", gender);
  if (weather) params.set("weather", weather);
  return params.toString();
}

/**
 * Clear cached catalog responses (e.g. after admin inventory/product mutations).
 */
export function invalidateProductsCache() {
  productsCache.clear();
}

/**
 * Fetch products from the backend with in-flight request deduplication
 * and short-lived in-memory caching across storefront views.
 * @returns {Promise<Array>} Array of product objects with variants
 */
export async function getProducts(options = {}) {
  const {
    search = "",
    category = "",
    gender = "",
    weather = "",
    force = false,
    maxAgeMs = DEFAULT_PRODUCTS_CACHE_TTL_MS,
  } = options;

  const query = buildProductsQuery({ search, category, gender, weather });
  const now = Date.now();

  if (!force) {
    const cached = productsCache.get(query);
    if (cached && now - cached.timestamp < maxAgeMs) {
      return cached.data;
    }

    if (inFlightRequests.has(query)) {
      return inFlightRequests.get(query);
    }
  }

  const url = query ? `${API_BASE_URL}/products?${query}` : `${API_BASE_URL}/products`;

  const requestPromise = (async () => {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`API error: ${response.status} ${response.statusText}`);
      }
      const data = await response.json();
      if (!Array.isArray(data)) {
        throw new Error("Unexpected products response");
      }
      productsCache.set(query, { data, timestamp: Date.now() });
      return data;
    } catch (error) {
      console.error("Failed to fetch products from API:", error.message);
      throw error;
    } finally {
      inFlightRequests.delete(query);
    }
  })();

  inFlightRequests.set(query, requestPromise);
  return requestPromise;
}

/**
 * Fetch active non-archived perfumes that have an active 100ml Full Bottle variant.
 * Returns only the qualifying 100ml Full Bottle variant(s) per product.
 */
export async function getRetailPacks(options = {}) {
  const { limit } = options;
  const params = new URLSearchParams();
  if (limit && Number(limit) > 0) {
    params.set("limit", String(limit));
  }
  const qs = params.toString();
  const url = qs
    ? `${API_BASE_URL}/products/retail-packs?${qs}`
    : `${API_BASE_URL}/products/retail-packs`;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`API error: ${response.status} ${response.statusText}`);
  }
  const data = await response.json();
  if (!Array.isArray(data)) {
    throw new Error("Unexpected retail packs response");
  }
  return data;
}

export async function getPartialBottles() {
  const response = await fetch(`${API_BASE_URL}/partial-bottles`);
  if (!response.ok) {
    throw new Error(`API error: ${response.status} ${response.statusText}`);
  }
  const data = await response.json();
  if (!Array.isArray(data)) {
    throw new Error("Unexpected partial bottles response");
  }
  return data;
}

export async function getPartialBottleById(id) {
  const response = await fetch(`${API_BASE_URL}/partial-bottles/${id}`);
  if (!response.ok) {
    throw new Error(response.status === 404 ? "Partial bottle not found" : `API error: ${response.status}`);
  }
  return response.json();
}
