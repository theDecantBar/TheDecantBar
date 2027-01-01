import { isAuthTokenError, notifyAuthExpired } from "../utils/authSession";

// The Decant Bar - Admin API Client Service

const getHeaders = (token) => ({
  "Content-Type": "application/json",
  Authorization: `Bearer ${token}`,
});

async function parseAdminResponse(res, fallbackMessage) {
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

export async function fetchAdminStats(token) {
  const res = await fetch("/api/admin/stats", {
    headers: getHeaders(token),
  });
  return parseAdminResponse(res, "Failed to load admin stats");
}

export async function fetchAdminOrders(token, { status = "All", search = "" } = {}) {
  const params = new URLSearchParams();
  if (status && status !== "All") params.append("status", status);
  if (search) params.append("search", search);

  const res = await fetch(`/api/admin/orders?${params.toString()}`, {
    headers: getHeaders(token),
  });
  return parseAdminResponse(res, "Failed to load orders");
}

export async function updateAdminOrderStatus(token, orderId, updateData) {
  const res = await fetch(`/api/admin/orders/${orderId}/status`, {
    method: "PUT",
    headers: getHeaders(token),
    body: JSON.stringify(updateData),
  });
  return parseAdminResponse(res, `Failed to update shipment details (HTTP ${res.status})`);
}

export async function fetchAdminProducts(token) {
  const res = await fetch("/api/admin/products", {
    headers: getHeaders(token),
  });
  return parseAdminResponse(res, "Failed to load products");
}

export async function uploadAdminProductImage(token, base64Data, filename) {
  const res = await fetch("/api/admin/upload-image", {
    method: "POST",
    headers: getHeaders(token),
    body: JSON.stringify({ image: base64Data, filename }),
  });
  return parseAdminResponse(res, "Failed to upload image");
}

export async function createAdminProduct(token, productData) {
  const res = await fetch("/api/admin/products", {
    method: "POST",
    headers: getHeaders(token),
    body: JSON.stringify(productData),
  });
  return parseAdminResponse(res, "Failed to create fragrance");
}

export async function updateAdminProduct(token, productId, productData) {
  const res = await fetch(`/api/admin/products/${productId}`, {
    method: "PUT",
    headers: getHeaders(token),
    body: JSON.stringify(productData),
  });
  return parseAdminResponse(res, "Failed to update fragrance");
}

export async function deleteAdminProduct(token, productId) {
  const res = await fetch(`/api/admin/products/${productId}`, {
    method: "DELETE",
    headers: getHeaders(token),
  });
  return parseAdminResponse(res, "Failed to delete fragrance");
}

export async function archiveAdminProduct(token, productId) {
  const res = await fetch(`/api/admin/products/${productId}/archive`, {
    method: "PUT",
    headers: getHeaders(token),
  });
  return parseAdminResponse(res, "Failed to archive product");
}

export async function unarchiveAdminProduct(token, productId) {
  const res = await fetch(`/api/admin/products/${productId}/unarchive`, {
    method: "PUT",
    headers: getHeaders(token),
  });
  return parseAdminResponse(res, "Failed to unarchive product");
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
  return parseAdminResponse(res, "Failed to load reviews");
}

export async function deleteAdminReview(token, reviewId) {
  const res = await fetch(`/api/admin/reviews/${reviewId}`, {
    method: "DELETE",
    headers: getHeaders(token),
  });
  return parseAdminResponse(res, "Failed to delete review");
}

export async function updateAdminVariantStock(token, variantId, { stock, active }) {
  const res = await fetch(`/api/admin/variants/${variantId}/stock`, {
    method: "PUT",
    headers: getHeaders(token),
    body: JSON.stringify({ stock, active }),
  });
  return parseAdminResponse(res, "Failed to update stock quantity");
}

export async function bulkUpdateAllAdminStock(token, stock = 10) {
  const res = await fetch(`/api/admin/variants/bulk-stock`, {
    method: "POST",
    headers: getHeaders(token),
    body: JSON.stringify({ stock }),
  });
  return parseAdminResponse(res, "Failed to bulk update stock");
}



export async function resendAdminOrderConfirmation(token, orderId) {
  const res = await fetch(`/api/admin/orders/${orderId}/resend-confirmation`, {
    method: "POST",
    headers: getHeaders(token),
  });
  return parseAdminResponse(res, "Failed to resend confirmation email");
}


export async function checkAdminPayment(token, orderId) {
  const res = await fetch(`/api/admin/orders/${orderId}/check-payment`, {
    method: "POST", headers: getHeaders(token),
  });
  return parseAdminResponse(res, "Could not check payment.");
}

// ─── Shared Fragrance Note Library & Image Search ──────────────────────────────
export async function searchAdminNoteImages(token, noteName, customQuery = "") {
  const params = new URLSearchParams();
  if (noteName) params.append("q", noteName);
  if (customQuery) params.append("customQuery", customQuery);

  const res = await fetch(`/api/admin/notes/search-images?${params.toString()}`, {
    headers: getHeaders(token),
  });
  return parseAdminResponse(res, "Failed to search images for note");
}

export async function saveAdminNoteImage(token, { noteName, imageUrl, imageBase64, filename, source }) {
  const res = await fetch("/api/admin/notes/save-image", {
    method: "POST",
    headers: getHeaders(token),
    body: JSON.stringify({ noteName, imageUrl, imageBase64, filename, source }),
  });
  return parseAdminResponse(res, "Failed to save fragrance note image");
}

export async function fetchAdminNotes(token) {
  const res = await fetch("/api/admin/notes", {
    headers: getHeaders(token),
  });
  return parseAdminResponse(res, "Failed to load shared fragrance notes");
}

// ─── Store Offers & Announcement Banner Rules ──────────────────────────────────
export async function fetchAdminOffers(token) {
  const res = await fetch("/api/admin/offers", {
    headers: getHeaders(token),
  });
  return parseAdminResponse(res, "Failed to load offers settings");
}

export async function updateAdminOffers(token, payload) {
  const res = await fetch("/api/admin/offers", {
    method: "PUT",
    headers: getHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseAdminResponse(res, "Failed to save offers");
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

export async function fetchAdminPartialBottles(token) {
  const res = await fetch("/api/admin/partial-bottles", {
    headers: getHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to load partial bottles");
  }
  return res.json();
}

export async function createAdminPartialBottle(token, payload) {
  const res = await fetch("/api/admin/partial-bottles", {
    method: "POST",
    headers: getHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to add partial bottle");
  }
  return res.json();
}

export async function updateAdminPartialBottle(token, id, payload) {
  const res = await fetch(`/api/admin/partial-bottles/${id}`, {
    method: "PUT",
    headers: getHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to update partial bottle");
  }
  return res.json();
}

export async function deleteAdminPartialBottle(token, id) {
  const res = await fetch(`/api/admin/partial-bottles/${id}`, {
    method: "DELETE",
    headers: getHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to delete partial bottle");
  }
  return res.json();
}

export async function initiateAdminOrderRefund(token, orderId, payload = {}) {
  const res = await fetch(`/api/admin/orders/${orderId}/refund`, {
    method: "POST",
    headers: getHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseAdminResponse(res, "Failed to initiate refund");
}

export async function collectAdminCodPayment(token, orderId) {
  const res = await fetch(`/api/admin/orders/${orderId}/collect-cod`, {
    method: "POST",
    headers: getHeaders(token),
  });
  return parseAdminResponse(res, "Failed to record COD payment");
}

export async function retryAdminOrderEmailLog(token, orderId, logId) {
  const res = await fetch(`/api/admin/orders/${orderId}/retry-email/${logId}`, {
    method: "POST",
    headers: getHeaders(token),
  });
  return parseAdminResponse(res, "Failed to retry email");
}
