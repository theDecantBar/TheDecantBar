import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, CheckCircle2, AlertCircle, X, Loader2 } from "lucide-react";
import { formatVariantLabel } from "../../utils/variantUtils";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Reusable black-and-gold modal for variant-specific Back-in-Stock email alerts.
 * Rendered via a portal so parent cards with overflow-hidden never clip it.
 */
function NotifyMeModalContent({ onClose, product, variant }) {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null); // { message, alreadySubscribed }

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && !submitting) {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose, submitting]);

  const variantLabel = formatVariantLabel(variant.size_ml, variant.variant_type);

  const handleSubmit = async (e) => {
    e.preventDefault();
    e.stopPropagation();

    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !EMAIL_REGEX.test(trimmed)) {
      setError("Please enter a valid email address.");
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      const response = await fetch("/api/products/notify-restock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: product.id,
          variantId: variant.id,
          email: trimmed,
          contactInfo: trimmed,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || "Could not register restock alert. Please try again.");
      }

      setResult({
        message:
          data.message ||
          `We'll email you as soon as ${product.name} ${variantLabel} is back in stock.`,
        alreadySubscribed: Boolean(data.alreadySubscribed),
        confirmationEmailSent:
          typeof data.confirmationEmailSent === "boolean"
            ? data.confirmationEmailSent
            : null,
      });
      setEmail("");
    } catch (err) {
      setError(err.message || "Could not register restock alert. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="notify-me-modal-title"
      data-interactive="true"
      onClick={(e) => {
        e.stopPropagation();
        if (!submitting) onClose();
      }}
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md rounded-2xl border border-[#c6a15b]/45 bg-[#151512] p-6 sm:p-7 shadow-[0_24px_60px_rgba(0,0,0,0.75)]"
      >
        <button
          type="button"
          onClick={() => !submitting && onClose()}
          aria-label="Close notification modal"
          className="absolute right-4 top-4 rounded-full p-1.5 text-[#8e8a82] transition hover:bg-white/5 hover:text-[#f4efe6] cursor-pointer"
        >
          <X size={18} />
        </button>

        <div className="flex items-start gap-4 pr-6">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#c6a15b]/40 bg-[#c6a15b]/12 text-[#c6a15b]">
            <Bell size={20} />
          </div>
          <div>
            <h3
              id="notify-me-modal-title"
              className="font-display text-xl sm:text-2xl leading-snug text-[#f4efe6]"
            >
              Missed your favourite fragrance?
            </h3>
            <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-[#bdb7aa]">
              Enter your email and we&apos;ll let you know when{" "}
              <span className="font-semibold text-[#f4efe6]">
                {product.name} {variantLabel}
              </span>{" "}
              is back in stock.
            </p>
          </div>
        </div>

        {result ? (
          <div className="mt-6 rounded-2xl border border-[#c6a15b]/40 bg-[#c6a15b]/10 p-5 text-center">
            <CheckCircle2 size={30} className="mx-auto text-[#c6a15b]" />
            <p className="mt-3 text-sm font-semibold text-[#f4efe6]">
              {result.alreadySubscribed
                ? "Already on the list"
                : result.confirmationEmailSent === true
                ? "Alert saved & confirmation sent!"
                : result.confirmationEmailSent === false
                ? "Alert saved (email pending)"
                : "You're on the alert list!"}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-[#c9c3b6]">
              {result.message}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-5 inline-flex items-center justify-center rounded-xl border border-[#c6a15b]/55 bg-[#1b1a16] px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.18em] text-[#e6d5b2] transition hover:bg-[#c6a15b] hover:text-[#11110f] cursor-pointer"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            <div>
              <label
                htmlFor={`notify-email-${product.id}-${variant.id}`}
                className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.2em] text-[#a7a194]"
              >
                Email Address
              </label>
              <input
                id={`notify-email-${product.id}-${variant.id}`}
                type="email"
                required
                autoFocus
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError("");
                }}
                placeholder="Enter your email address"
                className="w-full rounded-xl border border-white/15 bg-[#11110f] px-4 py-3 text-sm text-[#f4efe6] placeholder:text-[#6f6a61] transition focus:border-[#c6a15b] focus:outline-none focus:ring-1 focus:ring-[#c6a15b]"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-400/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200"
              >
                <AlertCircle size={15} className="mt-0.5 shrink-0 text-red-300" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#c6a15b] px-5 text-xs font-bold uppercase tracking-[0.2em] text-[#11110f] transition hover:bg-[#d8c08a] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  <span>Subscribing...</span>
                </>
              ) : (
                <>
                  <Bell size={14} />
                  <span>Notify Me</span>
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
}

export default function NotifyMeModal({ open, onClose, product, variant }) {
  if (!open || !product || !variant) return null;
  return (
    <NotifyMeModalContent
      key={`${product.id}-${variant.id}`}
      onClose={onClose}
      product={product}
      variant={variant}
    />
  );
}
