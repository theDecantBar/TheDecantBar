import { isAuthTokenError, notifyAuthExpired } from "../utils/authSession";

const API_BASE_URL = import.meta.env.VITE_API_URL || "/api";

/**
 * Safely parse HTTP response and handle non-JSON (e.g. HTML 404/500/proxy errors)
 * to avoid "Unexpected token '<', '<!DOCTYPE' is not valid JSON" errors in the browser.
 */
async function handleApiResponse(
  response,
  defaultErrorMsg = "Request failed.",
  { isAuthenticated = false } = {}
) {
  const contentType = response.headers.get("content-type") || "";

  if (!contentType.includes("application/json")) {
    // Non-JSON response (e.g. HTML 404/502/500 or plain text)
    await response.text().catch(() => "");
    if (!response.ok) {
      if (isAuthenticated && response.status === 401) {
        notifyAuthExpired();
      }
      const err = new Error(
        `Server returned ${response.status} (${response.statusText || "Error"}). Please verify that the backend API server is running.`
      );
      err.status = response.status;
      throw err;
    }
    throw new Error("Unexpected non-JSON response from server.");
  }

  let data;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const errorMsg = data?.message || data?.error || defaultErrorMsg;
    if (isAuthTokenError(response.status, data, isAuthenticated)) {
      notifyAuthExpired(errorMsg);
    }
    const err = new Error(errorMsg);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export async function googleAuthApi(payload) {
  const response = await fetch(`${API_BASE_URL}/auth/google`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  return handleApiResponse(response, "Google authentication failed.");
}

export async function loginUser(credentials) {
  const response = await fetch(`${API_BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(credentials),
  });

  return handleApiResponse(response, "Failed to log in.");
}

export async function registerUser(userData) {
  const response = await fetch(`${API_BASE_URL}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(userData),
  });

  return handleApiResponse(response, "Failed to create account.");
}

export async function getProfile(token) {
  const response = await fetch(`${API_BASE_URL}/auth/me`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  return handleApiResponse(response, "Failed to retrieve profile.", {
    isAuthenticated: Boolean(token),
  });
}

export async function updateProfile(profileData, token) {
  const response = await fetch(`${API_BASE_URL}/auth/profile`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(profileData),
  });

  return handleApiResponse(response, "Failed to update profile.", {
    isAuthenticated: Boolean(token),
  });
}

export async function changePassword(passwordData, token) {
  const response = await fetch(`${API_BASE_URL}/auth/change-password`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(passwordData),
  });

  return handleApiResponse(response, "Failed to change password.", {
    isAuthenticated: Boolean(token),
  });
}

export async function createCashfreeOrderApi(payload, token = null) {
  const headers = { "Content-Type": "application/json" };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}/orders/create-cashfree-order`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });

  return handleApiResponse(response, "Failed to initiate online payment.", {
    isAuthenticated: Boolean(token),
  });
}

export async function retrySavedPayment(id, token, options = {}) {
  const response = await fetch(`${API_BASE_URL}/orders/${id}/retry-payment`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(options),
  });
  return handleApiResponse(response, "Unable to check payment.", {
    isAuthenticated: Boolean(token),
  });
}

export async function verifyPaymentAndPlaceOrder(orderData, token = null) {
  const headers = { "Content-Type": "application/json" };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}/orders/verify-payment`, {
    method: "POST",
    headers,
    body: JSON.stringify(orderData),
  });

  return handleApiResponse(response, "Failed to confirm payment and place order.", {
    isAuthenticated: Boolean(token),
  });
}

export const placeOrder = async (orderData, token = null) => {
  return verifyPaymentAndPlaceOrder(orderData, token);
};

export async function fetchMyOrders(token) {
  const response = await fetch(`${API_BASE_URL}/orders/my-orders`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  return handleApiResponse(response, "Failed to load order history.", {
    isAuthenticated: Boolean(token),
  });
}

export async function sendSignupOtpApi(email) {
  const response = await fetch(`${API_BASE_URL}/auth/send-signup-otp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  return handleApiResponse(response, "Failed to send verification code.");
}

export async function verifySignupOtpApi(payload) {
  const response = await fetch(`${API_BASE_URL}/auth/verify-signup-otp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleApiResponse(response, "Failed to verify registration code.");
}

export async function sendForgotPasswordOtpApi(email) {
  const response = await fetch(`${API_BASE_URL}/auth/forgot-password-otp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  return handleApiResponse(response, "Failed to send reset code.");
}

export async function resetPasswordOtpApi(payload) {
  const response = await fetch(`${API_BASE_URL}/auth/reset-password-otp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleApiResponse(response, "Failed to reset password.");
}
export async function sendContactEnquiryApi(payload) {
  const response = await fetch(`${API_BASE_URL}/contact`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  return handleApiResponse(response, "Failed to send contact enquiry.");
}

export async function validatePromoCodeApi(payload, token = null) {
  const headers = { "Content-Type": "application/json" };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const response = await fetch(`${API_BASE_URL}/offers/validate-promo`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });

  return handleApiResponse(response, "Invalid promo code.");
}
