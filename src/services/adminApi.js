// The Decant Bar - Admin API Client Service

const getHeaders = (token) => ({
  "Content-Type": "application/json",
  Authorization: `Bearer ${token}`,
});

export async function fetchAdminStats(token) {
  const res = await fetch("/api/admin/stats", {
    headers: getHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to load admin stats");
  }
  return res.json();
}

export async function fetchAdminOrders(token, { status = "All", search = "" } = {}) {
  const params = new URLSearchParams();
  if (status && status !== "All") params.append("status", status);
  if (search) params.append("search", search);

  const res = await fetch(`/api/admin/orders?${params.toString()}`, {
    headers: getHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to load orders");
  }
  return res.json();
}

export async function updateAdminOrderStatus(token, orderId, updateData) {
  const res = await fetch(`/api/admin/orders/${orderId}/status`, {
    method: "PUT",
    headers: getHeaders(token),
    body: JSON.stringify(updateData),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || `Failed to update shipment details (HTTP ${res.status})`);
  }
  return res.json();
}

export async function fetchAdminProducts(token) {
  const res = await fetch("/api/admin/products", {
    headers: getHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to load products");
  }
  return res.json();
}

export async function uploadAdminProductImage(token, base64Data, filename) {
  const res = await fetch("/api/admin/upload-image", {
    method: "POST",
    headers: getHeaders(token),
    body: JSON.stringify({ image: base64Data, filename }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to upload image");
  }
  return res.json();
}

export async function createAdminProduct(token, productData) {
  const res = await fetch("/api/admin/products", {
    method: "POST",
    headers: getHeaders(token),
    body: JSON.stringify(productData),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to create fragrance");
  }
  return res.json();
}

export async function updateAdminProduct(token, productId, productData) {
  const res = await fetch(`/api/admin/products/${productId}`, {
    method: "PUT",
    headers: getHeaders(token),
    body: JSON.stringify(productData),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to update fragrance");
  }
  return res.json();
}

export async function deleteAdminProduct(token, productId) {
  const res = await fetch(`/api/admin/products/${productId}`, {
    method: "DELETE",
    headers: getHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to delete fragrance");
  }
  return res.json();
}

export async function archiveAdminProduct(token, productId) {
  const res = await fetch(`/api/admin/products/${productId}/archive`, {
    method: "PUT",
    headers: getHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to archive product");
  }
  return res.json();
}

export async function unarchiveAdminProduct(token, productId) {
  const res = await fetch(`/api/admin/products/${productId}/unarchive`, {
    method: "PUT",
    headers: getHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to unarchive product");
  }
  return res.json();
}

export async function setAdminProductArchiveStatus(token, productId, isArchived) {
  return isArchived
    ? archiveAdminProduct(token, productId)
    : unarchiveAdminProduct(token, productId);
}

export async function fetchAdminReviews(token) {
  const res = await fetch("/api/admin/reviews", {
    headers: getHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to load reviews");
  }
  return res.json();
}

export async function deleteAdminReview(token, reviewId) {
  const res = await fetch(`/api/admin/reviews/${reviewId}`, {
    method: "DELETE",
    headers: getHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to delete review");
  }
  return res.json();
}

export async function updateAdminVariantStock(token, variantId, { stock, active }) {
  const res = await fetch(`/api/admin/variants/${variantId}/stock`, {
    method: "PUT",
    headers: getHeaders(token),
    body: JSON.stringify({ stock, active }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to update stock quantity");
  }
  return res.json();
}

export async function bulkUpdateAllAdminStock(token, stock = 10) {
  const res = await fetch(`/api/admin/variants/bulk-stock`, {
    method: "POST",
    headers: getHeaders(token),
    body: JSON.stringify({ stock }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to bulk update stock");
  }
  return res.json();
}



export async function resendAdminOrderConfirmation(token, orderId) {
  const res = await fetch(`/api/admin/orders/${orderId}/resend-confirmation`, {
    method: "POST",
    headers: getHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to resend confirmation email");
  }
  return res.json();
}


export async function checkAdminPayment(token, orderId) {
  const res = await fetch(`/api/admin/orders/${orderId}/check-payment`, {
    method: "POST", headers: getHeaders(token),
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.message || "Could not check payment.");
  return result;
}

// ─── Shared Fragrance Note Library & Image Search ──────────────────────────────
export async function searchAdminNoteImages(token, noteName, customQuery = "") {
  const params = new URLSearchParams();
  if (noteName) params.append("q", noteName);
  if (customQuery) params.append("customQuery", customQuery);

  const res = await fetch(`/api/admin/notes/search-images?${params.toString()}`, {
    headers: getHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to search images for note");
  }
  return res.json();
}

export async function saveAdminNoteImage(token, { noteName, imageUrl, imageBase64, filename, source }) {
  const res = await fetch("/api/admin/notes/save-image", {
    method: "POST",
    headers: getHeaders(token),
    body: JSON.stringify({ noteName, imageUrl, imageBase64, filename, source }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to save fragrance note image");
  }
  return res.json();
}

export async function fetchAdminNotes(token) {
  const res = await fetch("/api/admin/notes", {
    headers: getHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to load shared fragrance notes");
  }
  return res.json();
}

// ─── Store Offers & Announcement Banner Rules ──────────────────────────────────
export async function fetchAdminOffers(token) {
  const res = await fetch("/api/admin/offers", {
    headers: getHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to load offers settings");
  }
  return res.json();
}

export async function updateAdminOffers(token, payload) {
  const res = await fetch("/api/admin/offers", {
    method: "PUT",
    headers: getHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to save offers");
  }
  return res.json();
}

export async function fetchAdminPromoCodes(token) {
  const res = await fetch("/api/admin/promo-codes", {
    headers: getHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to load promo codes");
  }
  return res.json();
}

export async function createAdminPromoCode(token, payload) {
  const res = await fetch("/api/admin/promo-codes", {
    method: "POST",
    headers: getHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to create promo code");
  }
  return res.json();
}

export async function updateAdminPromoCode(token, id, payload) {
  const res = await fetch(`/api/admin/promo-codes/${id}`, {
    method: "PUT",
    headers: getHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to update promo code");
  }
  return res.json();
}

export async function deleteAdminPromoCode(token, id) {
  const res = await fetch(`/api/admin/promo-codes/${id}`, {
    method: "DELETE",
    headers: getHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to delete promo code");
  }
  return res.json();
}

export async function initiateAdminOrderRefund(token, orderId, payload = {}) {
  const res = await fetch(`/api/admin/orders/${orderId}/refund`, {
    method: "POST",
    headers: getHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to initiate refund");
  }
  return res.json();
}

export async function collectAdminCodPayment(token, orderId) {
  const res = await fetch(`/api/admin/orders/${orderId}/collect-cod`, {
    method: "POST",
    headers: getHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to record COD payment");
  }
  return res.json();
}

export async function retryAdminOrderEmailLog(token, orderId, logId) {
  const res = await fetch(`/api/admin/orders/${orderId}/retry-email/${logId}`, {
    method: "POST",
    headers: getHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to retry email");
  }
  return res.json();
}
