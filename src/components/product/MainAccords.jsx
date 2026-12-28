import { prepareAccordBars } from "../../utils/accordUtils";

/**
 * Fragrantica-style Main Accords component displaying consistent colour-mapped,
 * weight-proportional horizontal bars synchronized with the Admin live preview.
 */
export default function MainAccords({ accords = [], className = "" }) {
  const accordBars = prepareAccordBars(accords, { minWidth: 32 });
  if (accordBars.length === 0) return null;

  return (
    <div className={`mt-4 pt-3.5 border-t border-white/10 ${className}`}>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs uppercase tracking-[0.2em] text-[#c6a15b] font-medium flex items-center gap-2">
          <span>Main Accords & Themes</span>
        </h3>
      </div>

      <div className="space-y-0.5 max-w-md">
        {accordBars.map((accord, idx) => {
          const isLightText = accord.textColor === "#f7f5f0";
          return (
            <div
              key={`${accord.name}-${idx}`}
              className="h-7 rounded-l-none rounded-r-md flex items-center justify-center px-3 transition-all duration-300 hover:brightness-110"
              style={{
                backgroundColor: accord.color,
                width: `${accord.widthPercent}%`,
              }}
            >
              <span
                className={`text-[12px] font-semibold tracking-wide lowercase truncate text-center leading-none ${
                  isLightText ? "drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]" : ""
                }`}
                style={{ color: accord.textColor }}
              >
                {accord.name}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
