import { isCashfreeSandboxConfigured } from "../services/cashfreeService.js";

export function onlinePaymentsEnabled() {
  if (process.env.ONLINE_PAYMENTS_ENABLED === "false") return false;
  // Strictly enforce Cashfree Sandbox mode during this migration phase.
  return isCashfreeSandboxConfigured();
}

export function blockDisabledOnlinePayments(res) {
  if (onlinePaymentsEnabled()) return false;
  res.status(503).json({
    message:
      "Online payments are currently unavailable. Please verify Cashfree Sandbox configuration.",
  });
  return true;
}
