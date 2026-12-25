const API_BASE_URL = import.meta.env.VITE_API_URL || "/api";

const authHeaders = (token) => ({
  "Content-Type": "application/json",
  Authorization: `Bearer ${token}`,
});

// ─── Public Storefront APIs ───────────────────────────────────────────────────

export async function fetchDiscoverySets() {
  const res = await fetch(`${API_BASE_URL}/discovery-sets`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to load discovery sets");
  }
  return res.json();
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
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to load discovery sets");
  }
  return res.json();
}

export async function createAdminDiscoverySet(token, payload) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to create discovery set");
  }
  return res.json();
}

export async function updateAdminDiscoverySet(token, id, payload) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${id}`, {
    method: "PUT",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to update discovery set");
  }
  return res.json();
}

export async function deleteAdminDiscoverySet(token, id) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${id}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to delete discovery set");
  }
  return res.json();
}

export async function addProductToAdminDiscoverySet(token, setId, productId) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/products`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ productId }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to add perfume to set");
  }
  return res.json();
}

export async function removeProductFromAdminDiscoverySet(token, setId, productId) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/products/${productId}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to remove perfume from set");
  }
  return res.json();
}

export async function reorderAdminDiscoverySetProducts(token, setId, productIds) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/products/reorder`, {
    method: "PUT",
    headers: authHeaders(token),
    body: JSON.stringify({ productIds }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to reorder perfumes");
  }
  return res.json();
}

// ─── Admin Discovery Set Sizes, Options & Pricing Matrix APIs ─────────────────

export async function addAdminDiscoverySetSize(token, setId, payload) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/sizes`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to add size variant");
  }
  return res.json();
}

export async function updateAdminDiscoverySetSize(token, setId, sizeId, payload) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/sizes/${sizeId}`, {
    method: "PUT",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to update size variant");
  }
  return res.json();
}

export async function deleteAdminDiscoverySetSize(token, setId, sizeId) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/sizes/${sizeId}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to delete size variant");
  }
  return res.json();
}

export async function addAdminDiscoverySetOption(token, setId, payload) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/options`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to add selection option");
  }
  return res.json();
}

export async function updateAdminDiscoverySetOption(token, setId, optionId, payload) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/options/${optionId}`, {
    method: "PUT",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to update selection option");
  }
  return res.json();
}

export async function deleteAdminDiscoverySetOption(token, setId, optionId) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/options/${optionId}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to delete selection option");
  }
  return res.json();
}

export async function saveAdminDiscoverySetPricingMatrix(token, setId, entries) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/pricing-matrix`, {
    method: "PUT",
    headers: authHeaders(token),
    body: JSON.stringify({ entries }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to save pricing matrix");
  }
  return res.json();
}

// ─── Quantity-Wise Size & Price APIs ──────────────────────────────────────────

export async function addOptionSizePrice(token, setId, optionId, { volume_ml, price }) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/options/${optionId}/sizes`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ volume_ml, price }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to add size variant");
  }
  return res.json();
}

export async function updateOptionSizePrice(token, setId, optionId, pricingId, { volume_ml, price }) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/options/${optionId}/sizes/${pricingId}`, {
    method: "PUT",
    headers: authHeaders(token),
    body: JSON.stringify({ volume_ml, price }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to update size variant");
  }
  return res.json();
}

export async function deleteOptionSizePrice(token, setId, optionId, pricingId) {
  const res = await fetch(`${API_BASE_URL}/admin/discovery-sets/${setId}/options/${optionId}/sizes/${pricingId}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to remove size variant");
  }
  return res.json();
}
