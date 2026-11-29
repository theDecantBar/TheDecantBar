import { getCashfreeConfig } from "../services/cashfreeService.js";

export function onlinePaymentsEnabled() {
  if (process.env.ONLINE_PAYMENTS_ENABLED === "false") return false;
  try {
    const config = getCashfreeConfig();
    if (
      process.env.VERCEL_ENV === "production" ||
      (process.env.NODE_ENV === "production" && process.env.VERCEL_ENV !== "preview")
    ) {
      return config.environment === "production";
    }
    return true;
  } catch {
    return false;
  }
}

export function blockDisabledOnlinePayments(res) {
  if (onlinePaymentsEnabled()) return false;
  res.status(503).json({
    message:
      "Online payments are currently unavailable. Please verify Cashfree configuration.",
  });
  return true;
}
