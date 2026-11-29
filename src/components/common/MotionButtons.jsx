import { useState, useCallback } from "react";
import { Heart } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";

/**
 * SquashAddButton
 * Applies physical Squash & Stretch animation to Add-to-Cart buttons across the site:
 * - While pressed: compresses wider & shorter (squash)
 * - On click: rebounds taller & narrower then settles cleanly (stretch -> settle)
 * - Plus an exaggerated golden shockwave ring when an action succeeds
 */
export function SquashAddButton({
  children,
  onClick,
  disabled = false,
  className = "",
  feedbackActive = false,
  type = "button",
  ...rest
}) {
  const shouldReduceMotion = useReducedMotion();
  const [burstCount, setBurstCount] = useState(0);

  const handlePress = useCallback(
    (event) => {
      if (disabled) return;
      setBurstCount((c) => c + 1);
      onClick?.(event);
    },
    [disabled, onClick]
  );

  const animateState =
    shouldReduceMotion || burstCount === 0
      ? { scaleX: 1, scaleY: 1 }
      : {
          scaleX: [1, 1.14, 0.91, 1.05, 1],
          scaleY: [1, 0.84, 1.12, 0.96, 1],
        };

  return (
    <motion.button
      type={type}
      disabled={disabled}
      onClick={handlePress}
      whileHover={
        shouldReduceMotion || disabled ? undefined : { scale: 1.03 }
      }
      whileTap={
        shouldReduceMotion || disabled
          ? undefined
          : { scaleX: 1.1, scaleY: 0.88 }
      }
      animate={animateState}
      key={burstCount > 0 ? undefined : "idle"}
      transition={{
        duration: 0.42,
        times: [0, 0.25, 0.55, 0.8, 1],
        ease: [0.22, 1, 0.36, 1],
      }}
      className={`relative overflow-visible ${className}`}
      {...rest}
    >
      {/* Exaggerated Feedback Halo Ring */}
      {!shouldReduceMotion && burstCount > 0 && (
        <motion.span
          key={`ripple-${burstCount}`}
          aria-hidden="true"
          initial={{ opacity: 0.75, scale: 0.85 }}
          animate={{ opacity: 0, scale: 1.55 }}
          transition={{ duration: 0.52, ease: "easeOut" }}
          className={`pointer-events-none absolute inset-0 rounded-[inherit] border-2 ${
            feedbackActive ? "border-[#f5dfb0]" : "border-[#c6a15b]"
          }`}
        />
      )}
      {children}
    </motion.button>
  );
}

/**
 * WishlistButton
 * Animated heart toggle with Exaggerated Feedback (elastic heart pop + radial burst).
 */
export function WishlistButton({
  active = false,
  onToggle,
  size = "sm",
  showLabel = false,
  className = "",
  label = "Wishlist",
}) {
  const shouldReduceMotion = useReducedMotion();
  const [pulseCount, setPulseCount] = useState(0);

  const handleClick = (event) => {
    event?.preventDefault();
    event?.stopPropagation();
    setPulseCount((c) => c + 1);
    onToggle?.(event);
  };

  const isCompact = size === "sm";

  return (
    <motion.button
      type="button"
      onClick={handleClick}
      aria-label={active ? `Remove ${label} from wishlist` : `Save ${label} to wishlist`}
      aria-pressed={active}
      title={active ? "Saved in wishlist" : "Save to wishlist"}
      whileHover={shouldReduceMotion ? undefined : { scale: 1.08 }}
      whileTap={
        shouldReduceMotion
          ? undefined
          : { scaleX: 1.14, scaleY: 0.84 }
      }
      className={`relative inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full border transition-colors ${
        active
          ? "border-[#c6a15b] bg-[#c6a15b]/20 text-[#d8c08a] shadow-[0_0_16px_rgba(198,161,91,0.3)]"
          : "border-white/15 bg-[#141412]/85 text-[#c5c1b9] backdrop-blur-md hover:border-[#c6a15b]/60 hover:text-[#f4efe6]"
      } ${
        showLabel
          ? "h-10 px-4 text-xs font-semibold uppercase tracking-[0.16em]"
          : isCompact
          ? "h-8 w-8 sm:h-9 sm:w-9"
          : "h-10 w-10"
      } ${className}`}
    >
      {!shouldReduceMotion && active && pulseCount > 0 && (
        <motion.span
          key={`wish-burst-${pulseCount}`}
          aria-hidden="true"
          initial={{ opacity: 0.85, scale: 0.7 }}
          animate={{ opacity: 0, scale: 1.8 }}
          transition={{ duration: 0.55, ease: "easeOut" }}
          className="pointer-events-none absolute inset-0 rounded-full border-2 border-[#c6a15b]"
        />
      )}

      <motion.span
        key={`heart-${active}-${pulseCount}`}
        animate={
          shouldReduceMotion || pulseCount === 0
            ? { scale: 1 }
            : active
            ? { scale: [1, 1.48, 0.84, 1.18, 1], rotate: [0, -10, 8, -4, 0] }
            : { scale: [1, 0.8, 1] }
        }
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="inline-flex items-center justify-center"
      >
        <Heart
          size={isCompact ? 15 : 17}
          strokeWidth={1.9}
          className={active ? "fill-[#c6a15b] text-[#c6a15b]" : ""}
        />
      </motion.span>

      {showLabel && <span>{active ? "Wishlisted" : "Save"}</span>}
    </motion.button>
  );
}
