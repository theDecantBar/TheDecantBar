const ACCORD_COLORS = {
  "warm spicy": "#9b4437",
  cinnamon: "#b65f32",
  woody: "#765442",
  sweet: "#a94e76",
  tobacco: "#5b3c2c",
  fruity: "#a74863",
  amber: "#b8752f",
  aromatic: "#47644b",
  vanilla: "#92754d",
  "fresh spicy": "#367b76",
  citrus: "#a38a32",
  floral: "#a65478",
  "white floral": "#8e7188",
  green: "#587746",
  aquatic: "#39788b",
  marine: "#306d7e",
  musky: "#746879",
  powdery: "#947f8d",
  leather: "#674638",
  smoky: "#554d49",
  earthy: "#75613e",
  mossy: "#53633e",
  coffee: "#64412f",
  chocolate: "#67402f",
  gourmand: "#9c5b48",
  salty: "#647d86",
  mineral: "#687782",
  herbal: "#55724e",
  rose: "#a5465a",
  iris: "#77628a",
  lavender: "#76628e",
  patchouli: "#566344",
  balsamic: "#79563d",
  animalic: "#70523f",
  conifer: "#3f6845",
  fresh: "#5a9995",
};

export function getAccordColor(name) {
  const key = String(name || "").toLowerCase().trim();
  if (ACCORD_COLORS[key]) return ACCORD_COLORS[key];
  const hue = [...key].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 360;
  return `hsl(${hue} 34% 37%)`;
}

export function getRawAccordWeight(accordItem) {
  if (!accordItem || typeof accordItem !== "object") return null;
  const candidate = accordItem.percentage ?? accordItem.weight ?? accordItem.pct;
  if (candidate === undefined || candidate === null || candidate === "") return null;
  const num = Number(candidate);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

/**
 * Shared accord normalization, sorting, and proportional bar width calculation
 * used identically by both the Admin live bar preview and storefront MainAccords.
 *
 * Rules:
 * - Equal weights ALWAYS produce identical bar widths regardless of list position.
 * - Sorted descending by weight (stable sort preserves original order on ties).
 * - Width = clamp((weight / maxWeight) * 100, minWidth, 100).
 */
export function prepareAccordBars(accords = [], { minWidth = 24 } = {}) {
  if (!Array.isArray(accords) || accords.length === 0) return [];

  const items = accords
    .map((accordItem, originalIndex) => {
      const name = typeof accordItem === "string" ? accordItem.trim() : String(accordItem?.name || "").trim();
      if (!name) return null;

      const color =
        typeof accordItem === "object" && accordItem?.color
          ? accordItem.color
          : getAccordColor(name);

      const rawWeight = getRawAccordWeight(accordItem);
      return {
        name,
        color,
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
      weight: null,
      widthPercent: Math.max(minWidth, 100 - idx * 10),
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
    weight: item.weight,
    widthPercent:
      maxWeight > 0
        ? Math.max(minWidth, Math.min(100, (item.weight / maxWeight) * 100))
        : minWidth,
  }));
}
