export const TOKEN_KEY = "tdb_token";
export const USER_KEY = "tdb_user";
export const AUTH_EXPIRED_EVENT = "tdb:auth-expired";

/**
 * Decode a JWT payload client-side to check its `exp` claim for UX/cleanup only.
 * Never rely on this as a security boundary — the server always verifies the signature.
 */
export function isTokenExpired(token) {
  if (!token || typeof token !== "string" || token === "null" || token === "undefined") {
    return true;
  }

  try {
    const parts = token.split(".");
    if (parts.length !== 3) return true;

    const base64Url = parts[1];
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const payload = JSON.parse(atob(padded));

    if (typeof payload?.exp !== "number") {
      return false;
    }

    return payload.exp * 1000 <= Date.now();
  } catch {
    return true;
  }
}

export function clearStoredAuth() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch {
    // Ignore storage access errors (e.g. private browsing restrictions)
  }
}

export function getValidStoredToken() {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) return null;
    if (isTokenExpired(token)) {
      clearStoredAuth();
      return null;
    }
    return token;
  } catch {
    return null;
  }
}

/**
 * Clear expired/invalid auth storage and notify AuthContext once.
 * Subsequent concurrent 401 responses while already logged out will not re-fire.
 */
export function notifyAuthExpired(reason = "Session expired. Please log in again.") {
  let hadToken;
  try {
    hadToken = Boolean(localStorage.getItem(TOKEN_KEY));
  } catch {
    hadToken = false;
  }

  clearStoredAuth();

  if (hadToken && typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(AUTH_EXPIRED_EVENT, { detail: { reason } })
    );
  }
}

/**
 * True if a 401 response indicates an expired or invalid session JWT.
 */
export function isAuthTokenError(status, data, hasBearerToken = false) {
  if (status !== 401) return false;
  if (data?.code === "TOKEN_EXPIRED" || data?.code === "INVALID_TOKEN") {
    return true;
  }
  return Boolean(hasBearerToken);
}
