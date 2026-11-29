export const onlinePaymentsEnabled =
  import.meta.env.VITE_ONLINE_PAYMENTS_ENABLED !== "false";

const CASHFREE_SDK_URL = "https://sdk.cashfree.com/js/v3/cashfree.js";
const CASHFREE_MODE = "sandbox";

export const loadCashfreeScript = () => {
  return new Promise((resolve) => {
    if (typeof window !== "undefined" && typeof window.Cashfree === "function") {
      resolve(true);
      return;
    }

    const existing = document.querySelector(`script[src="${CASHFREE_SDK_URL}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve(true), { once: true });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = CASHFREE_SDK_URL;
    script.async = true;
    script.onload = () => resolve(typeof window.Cashfree === "function");
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
};

/**
 * Open Cashfree Hosted Checkout strictly in Sandbox mode.
 */
export async function openCashfreeCheckout({
  paymentSessionId,
  redirectTarget = "_modal",
}) {
  if (!paymentSessionId) {
    throw new Error("Missing Cashfree payment session ID.");
  }

  const loaded = await loadCashfreeScript();
  if (!loaded || typeof window.Cashfree !== "function") {
    throw new Error(
      "Cashfree payment gateway failed to load. Please check your internet connection."
    );
  }

  const cashfree = window.Cashfree({ mode: CASHFREE_MODE });
  return cashfree.checkout({
    paymentSessionId,
    redirectTarget,
  });
}
