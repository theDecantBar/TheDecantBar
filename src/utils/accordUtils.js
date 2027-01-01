export const ACCORD_COLORS = {
  citrus: "#f2e53b",
  amber: "#b84a0b",
  woody: "#6e3f16",
  "fresh spicy": "#659e1c",
  aromatic: "#2f806b",
  "warm spicy": "#c73d08",
  fresh: "#69999c",
  smoky: "#615661",
  balsamic: "#75573b",
  powdery: "#b8b0a8",
  leather: "#734b3d",
  rum: "#8f2511",
  tobacco: "#876022",
  sweet: "#b82e3f",
  vanilla: "#b8bc93",
  animalic: "#634121",
  iris: "#7c6d8e",
  earthy: "#4f4232",
  violet: "#7c14b5",
  floral: "#ba4c6a",
  green: "#27631d",
  fruity: "#d4411e",
  metallic: "#64747d",
  musky: "#aea4b0",
  cinnamon: "#b65f32",
  "white floral": "#a58da0",
  aquatic: "#39788b",
  marine: "#306d7e",
  mossy: "#53633e",
  coffee: "#64412f",
  chocolate: "#67402f",
  gourmand: "#9c5b48",
  salty: "#647d86",
  mineral: "#687782",
  herbal: "#55724e",
  rose: "#a5465a",
  lavender: "#76628e",
  patchouli: "#566344",
  conifer: "#3f6845",
  "soft spicy": "#c08d58",
  caramel: "#c48423",
  ozonic: "#7fa7b5",
  aldehydic: "#9fb0b8",
  tropical: "#d99b26",
  nutty: "#8a6239",
  honey: "#c9962b",
  lactonic: "#c9c2b6",
  oud: "#4f3222",
  whiskey: "#b38b2d",
  coconut: "#e6dfce",
};

export function normalizeHexColor(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return null;
}

export function getAccordColor(name) {
  const key = String(name || "").toLowerCase().trim();
  if (ACCORD_COLORS[key]) return ACCORD_COLORS[key];
  const hue = [...key].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 360;
  return `hsl(${hue} 34% 40%)`;
}

/**
 * Returns high-contrast readable text color (#161614 or #ffffff)
 * for any hex accord bar background using relative luminance.
 */
export function getAccordTextColor(color) {
  const hex = String(color || "").trim().replace("#", "");
  if (!/^[0-9a-f]{6}$/i.test(hex)) return "#f4efe6";

  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;
  const toLinear = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

  return luminance > 0.36 ? "#161614" : "#f7f5f0";
}

export function getRawAccordWeight(accordItem) {
  if (!accordItem || typeof accordItem !== "object") return null;
  const candidate = accordItem.percentage ?? accordItem.weight ?? accordItem.pct;
  if (candidate === undefined || candidate === null || candidate === "") return null;
  const num = Number(candidate);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

/**
 * Shared accord normalization, sorting, colour resolution, and proportional
 * bar width calculation used identically by both the Admin live bar preview and
 * storefront MainAccords.
 *
 * Rules:
 * - Preserves any valid custom colour saved by the admin for that accord.
 * - Falls back to the centralized colour map only when no valid colour is saved.
 * - Equal weights ALWAYS produce identical bar widths regardless of list position.
 * - Sorted descending by weight (stable sort preserves original order on ties).
 * - Width = clamp((weight / maxWeight) * 100, minWidth, 100).
 */
export function prepareAccordBars(accords = [], { minWidth = 28 } = {}) {
  if (!Array.isArray(accords) || accords.length === 0) return [];

  const items = accords
    .map((accordItem, originalIndex) => {
      const name = typeof accordItem === "string" ? accordItem.trim() : String(accordItem?.name || "").trim();
      if (!name) return null;

      // Respect any valid custom colour chosen by the admin; fall back to default only when missing
      const customColor =
        typeof accordItem === "object" && accordItem !== null
          ? normalizeHexColor(accordItem.color)
          : null;
      const color = customColor || getAccordColor(name);
      const textColor = getAccordTextColor(color);
      const rawWeight = getRawAccordWeight(accordItem);
      return {
        name,
        color,
        textColor,
        rawWeight,
        originalIndex,
      };
    })
    .filter(Boolean);

  if (items.length === 0) return [];

  const hasAnyExplicitWeight = items.some((item) => item.rawWeight !== null);

  if (!hasAnyExplicitWeight) {
    // Fallback for legacy unweighted string arrays (e.g. ["citrus", "fresh"])
    return items.map((item, idx) => ({
      name: item.name,
      color: item.color,
      textColor: item.textColor,
      weight: null,
      widthPercent: Math.max(minWidth, 100 - idx * 8),
    }));
  }

  const normalized = items.map((item) => ({
    ...item,
    weight: item.rawWeight !== null ? item.rawWeight : 50,
  }));

  normalized.sort((a, b) => b.weight - a.weight || a.originalIndex - b.originalIndex);

  const maxWeight = Math.max(...normalized.map((item) => item.weight), 0);

  return normalized.map((item) => ({
    name: item.name,
    color: item.color,
    textColor: item.textColor,
    weight: item.weight,
    widthPercent:
      maxWeight > 0
        ? Math.max(minWidth, Math.min(100, (item.weight / maxWeight) * 100))
        : minWidth,
  }));
}
