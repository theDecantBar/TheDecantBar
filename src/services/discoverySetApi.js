import { isAuthTokenError, notifyAuthExpired } from "../utils/authSession";

const API_BASE_URL = import.meta.env.VITE_API_URL || "/api";

const authHeaders = (token) => ({
  "Content-Type": "application/json",
  Authorization: `Bearer ${token}`,
});

async function parseAdminRes(res, fallbackMessage) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (isAuthTokenError(res.status, data, true)) {
      notifyAuthExpired(data.message);
    }
    const err = new Error(data.message || fallbackMessage);
    err.status = res.status;
    throw err;
  }
  return data;
}

// ─── Public Storefront APIs ───────────────────────────────────────────────────

export async function fetchDiscoverySetsStatus() {
  try {
    const res = await fetch(`${API_BASE_URL}/discovery-sets/status`);
    if (!res.ok) {
      return { status: "coming_soon", comingSoon: true };
    }
    const data = await res.json();
    const status = data?.status === "active" ? "active" : "coming_soon";
    return { status, comingSoon: status === "coming_soon" };
  } catch {
    return { status: "coming_soon", comingSoon: true };
  }
}

export async function fetchDiscoverySets() {
  const res = await fetch(`${API_BASE_URL}/discovery-sets`);
  return parseAdminRes(res, "Failed to load discovery sets");
}

export async function fetchDiscoverySetBySlug(slug) {
  const res = await fetch(`${API_BASE_URL}/discovery-sets/${encodeURIComponent(slug)}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const error = new Error(err.message || "Discovery set not found");
    error.status = res.status;
    throw error;
  }
  return res.json();
}

// ─── Admin Discovery Sets APIs ────────────────────────────────────────────────

export async function fetchAdminDiscoverySets(token) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets`, {
    headers: authHeaders(token),
  });
  return parseAdminRes(res, "Failed to load discovery sets");
}

export async function createAdminDiscoverySet(token, payload) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseAdminRes(res, "Failed to create discovery set");
}

export async function updateAdminDiscoverySet(token, id, payload) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${id}`, {
    method: "PUT",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseAdminRes(res, "Failed to update discovery set");
}

export async function deleteAdminDiscoverySet(token, id) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${id}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  return parseAdminRes(res, "Failed to delete discovery set");
}

export async function addProductToAdminDiscoverySet(token, setId, productId) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/products`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ productId }),
  });
  return parseAdminRes(res, "Failed to add perfume to set");
}

export async function removeProductFromAdminDiscoverySet(token, setId, productId) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/products/${productId}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  return parseAdminRes(res, "Failed to remove perfume from set");
}

export async function reorderAdminDiscoverySetProducts(token, setId, productIds) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/products/reorder`, {
    method: "PUT",
    headers: authHeaders(token),
    body: JSON.stringify({ productIds }),
  });
  return parseAdminRes(res, "Failed to reorder perfumes");
}

// ─── Admin Discovery Set Sizes, Options & Pricing Matrix APIs ─────────────────

export async function addAdminDiscoverySetSize(token, setId, payload) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/sizes`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseAdminRes(res, "Failed to add size variant");
}

export async function updateAdminDiscoverySetSize(token, setId, sizeId, payload) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/sizes/${sizeId}`, {
    method: "PUT",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseAdminRes(res, "Failed to update size variant");
}

export async function deleteAdminDiscoverySetSize(token, setId, sizeId) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/sizes/${sizeId}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  return parseAdminRes(res, "Failed to delete size variant");
}

export async function addAdminDiscoverySetOption(token, setId, payload) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/options`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseAdminRes(res, "Failed to add selection option");
}

export async function updateAdminDiscoverySetOption(token, setId, optionId, payload) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/options/${optionId}`, {
    method: "PUT",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseAdminRes(res, "Failed to update selection option");
}

export async function deleteAdminDiscoverySetOption(token, setId, optionId) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/options/${optionId}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  return parseAdminRes(res, "Failed to delete selection option");
}

export async function saveAdminDiscoverySetPricingMatrix(token, setId, entries) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/pricing-matrix`, {
    method: "PUT",
    headers: authHeaders(token),
    body: JSON.stringify({ entries }),
  });
  return parseAdminRes(res, "Failed to save pricing matrix");
}

// ─── Quantity-Wise Size & Price APIs ──────────────────────────────────────────

export async function addOptionSizePrice(token, setId, optionId, { volume_ml, price }) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/options/${optionId}/sizes`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ volume_ml, price }),
  });
  return parseAdminRes(res, "Failed to add size variant");
}

export async function updateOptionSizePrice(token, setId, optionId, pricingId, { volume_ml, price }) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/options/${optionId}/sizes/${pricingId}`, {
    method: "PUT",
    headers: authHeaders(token),
    body: JSON.stringify({ volume_ml, price }),
  });
  return parseAdminRes(res, "Failed to update size variant");
}

export async function deleteOptionSizePrice(token, setId, optionId, pricingId) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/options/${optionId}/sizes/${pricingId}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  return parseAdminRes(res, "Failed to remove size variant");
}

export async function updateAdminDiscoverySetsStatus(token, status) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/storefront-status`, {
    method: "PUT",
    headers: authHeaders(token),
    body: JSON.stringify({ status }),
  });
  return parseAdminRes(res, "Failed to update Discovery Sets storefront status");
}
