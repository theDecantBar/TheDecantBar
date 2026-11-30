import {
  getCitiesForState,
  normalizeIndianStateName,
} from "../data/indianLocations.js";

const pincodeCache = new Map();

function deriveCityFromPostOffices(postOffices, normalizedState) {
  const stateCities = getCitiesForState(normalizedState);
  const first = postOffices[0] || {};
  const rawDistrict = String(first.District || "").trim();
  const rawBlock = String(first.Block || "").trim();
  const rawDivision = String(first.Division || "").trim();

  const candidates = [
    rawDistrict,
    rawBlock && rawBlock.toUpperCase() !== "NA" ? rawBlock : "",
    rawDivision,
    first.Name,
  ]
    .map((c) =>
      String(c || "")
        .replace(/\s+(Urban|Rural|East|West|North|South)$/i, "")
        .trim()
    )
    .filter(Boolean);

  for (const candidate of candidates) {
    const matched = stateCities.find(
      (city) => city.toLowerCase() === candidate.toLowerCase()
    );
    if (matched) return matched;
  }

  return rawDistrict || candidates[0] || "";
}

/**
 * Look up an Indian 6-digit PIN code via India Post's public API.
 * Caches successful lookups in memory to prevent duplicate network calls.
 */
export async function lookupIndianPincode(pincode, { signal } = {}) {
  const cleanPin = String(pincode || "").replace(/\D/g, "");
  if (!/^[1-9]\d{5}$/.test(cleanPin)) {
    throw new Error("Please enter a valid 6-digit Indian PIN code.");
  }

  if (pincodeCache.has(cleanPin)) {
    return pincodeCache.get(cleanPin);
  }

  const response = await fetch(
    `https://api.postalpincode.in/pincode/${cleanPin}`,
    {
      method: "GET",
      signal,
    }
  );

  if (!response.ok) {
    throw new Error("PIN code lookup service is temporarily unavailable.");
  }

  const payload = await response.json();
  const record = Array.isArray(payload) ? payload[0] : null;

  if (
    !record ||
    record.Status !== "Success" ||
    !Array.isArray(record.PostOffice) ||
    record.PostOffice.length === 0
  ) {
    throw new Error("Could not find location for this PIN code.");
  }

  const postOffices = record.PostOffice;
  const rawState = postOffices[0]?.State || "";
  const state = normalizeIndianStateName(rawState) || String(rawState).trim();
  const city = deriveCityFromPostOffices(postOffices, state);

  const localities = Array.from(
    new Set(
      postOffices
        .map((po) => String(po.Name || "").trim())
        .filter(Boolean)
    )
  );

  const result = {
    pincode: cleanPin,
    state,
    city,
    district: String(postOffices[0]?.District || "").trim(),
    localities,
  };

  pincodeCache.set(cleanPin, result);
  return result;
}
