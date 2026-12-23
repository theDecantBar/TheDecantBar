export const VARIANT_TYPES = [
  { value: "official_sample", label: "Official Sample", shortLabel: "Official Sample", sortOrder: 1 },
  { value: "sample", label: "Sample", shortLabel: "Sample", sortOrder: 2 },
  { value: "travel_spray", label: "Travel Spray", shortLabel: "Travel Spray", sortOrder: 3 },
  { value: "full_bottle", label: "Full Bottle", shortLabel: "Full Bottle", sortOrder: 4 },
];

const VARIANT_TYPE_MAP = new Map(VARIANT_TYPES.map((t) => [t.value, t]));

export function isValidVariantType(value) {
  return typeof value === "string" && VARIANT_TYPE_MAP.has(value.trim().toLowerCase());
}

export function normalizeVariantType(value) {
  if (typeof value === "string") {
    const clean = value.trim().toLowerCase();
    if (VARIANT_TYPE_MAP.has(clean)) return clean;
  }
  return "sample";
}

export function getVariantTypeLabel(variantType) {
  const entry = VARIANT_TYPE_MAP.get(normalizeVariantType(variantType));
  return entry ? entry.label : "Sample";
}

export function getVariantSortOrder(variantType) {
  const entry = VARIANT_TYPE_MAP.get(normalizeVariantType(variantType));
  return entry ? entry.sortOrder : 99;
}

export function formatSizeMl(sizeMl) {
  const num = Number(sizeMl);
  if (!Number.isFinite(num) || num <= 0) return String(sizeMl ?? "");
  return Number.isInteger(num) ? String(num) : String(parseFloat(num.toFixed(2)));
}

export function formatVariantLabel(sizeMl, variantType = "sample", { uppercase = false } = {}) {
  const size = formatSizeMl(sizeMl);
  const label = getVariantTypeLabel(variantType);
  const formatted = `${size}ml ${label}`;
  return uppercase ? formatted.toUpperCase() : formatted;
}
