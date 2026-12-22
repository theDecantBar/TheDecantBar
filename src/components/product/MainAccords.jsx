import { prepareAccordBars } from "../../utils/accordUtils";

/**
 * Main Accords component displaying weight-proportional accord bars
 * synchronized with the Admin live bar chart preview.
 */
export default function MainAccords({ accords = [], className = "" }) {
  const accordBars = prepareAccordBars(accords, { minWidth: 24 });
  if (accordBars.length === 0) return null;

  return (
    <div className={`mt-4 pt-3.5 border-t border-white/10 ${className}`}>
      <div className="flex items-center justify-between mb-2.5">
        <h3 className="text-xs uppercase tracking-[0.2em] text-[#c6a15b] font-medium flex items-center gap-2">
          <span>Main Accords & Themes</span>
        </h3>
      </div>

      <div className="space-y-1.5 max-w-md">
        {accordBars.map((accord, idx) => (
          <div
            key={`${accord.name}-${idx}`}
            className="h-6 rounded-2xl flex items-center px-3 border border-white/5 shadow-sm transition-all duration-300 hover:brightness-110"
            style={{
              backgroundColor: accord.color,
              width: `${accord.widthPercent}%`,
            }}
          >
            <span className="text-[11px] font-medium text-white/95 tracking-wide capitalize drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)] truncate">
              {accord.name}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
