import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  Plus, Search, Edit2, Trash2, ExternalLink, X, Upload, Loader2,
  ChevronDown, ChevronUp, Check, Droplets, Package,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import {
  fetchAdminProducts, createAdminProduct, updateAdminProduct,
  deleteAdminProduct, uploadAdminProductImage,
  searchAdminNoteImages, saveAdminNoteImage, fetchAdminNotes,
} from "../../services/adminApi";
import { getPerfumeProfile, KNOWN_PERFUMES } from "../../data/perfumeNotes";
import { getAccordColor, normalizeHexColor, prepareAccordBars } from "../../utils/accordUtils";
import { VARIANT_TYPES, normalizeVariantType, formatVariantLabel } from "../../utils/variantUtils";
import {
  getNoteVisual,
  getAvailableNoteOptions,
  registerCustomNote,
  formatNoteName,
  registerAllCustomNotes,
  updateNoteImageInRegistry,
} from "../../data/fragranceNotesData";

const CATEGORIES = ["Designer", "Niche", "Middle Eastern"];
const GENDERS = ["Men", "Women", "Unisex"];
const CONCENTRATIONS = ["EDP", "EDT", "Extrait de Parfum", "Parfum", "Elixir", "EDC", "Eau Fraiche"];
const SEASON_CHIPS = ["Winter", "Summer", "All-Season"];
const LONGEVITY_OPTIONS = ["2 – 4 Hours", "4 – 6 Hours", "6 – 8 Hours", "8 – 10 Hours", "10 – 13 Hours", "13+ Hours"];
const PROJECTION_OPTIONS = ["Soft & Intimate", "Moderate", "Good Sillage", "Strong & Enveloping", "Beast Mode"];
const ACCORD_COLORS = ["#8B4513", "#9c2759", "#b85428", "#d9822b", "#c49e49", "#6e4f32", "#4a4a4e", "#2d6a4f", "#1d3557", "#5c4a7f", "#a8332a", "#3d6b8f", "#7a5c3d", "#4f7942", "#8e6b3a"];
const WHEN_TO_WEAR_DEFAULTS = { winter: 50, spring: 50, summer: 50, fall: 50, day: 50, night: 50 };

const POPULAR_BRANDS = [
  "Acqua di Parma",
  "Afnan",
  "Al Haramain",
  "Amouage",
  "Armaf",
  "Azzaro",
  "Bentley",
  "Bespoke Collection",
  "Burberry",
  "Bvlgari",
  "Byredo",
  "Carolina Herrera",
  "Cartier",
  "Chanel",
  "Clive Christian",
  "Creed",
  "Dior",
  "Diptyque",
  "Dolce & Gabbana",
  "Frederic Malle",
  "French Avenue",
  "Giorgio Armani",
  "Givenchy",
  "Gucci",
  "Guerlain",
  "Hermès",
  "Hugo Boss",
  "Initio Parfums Prives",
  "Issey Miyake",
  "Jean Paul Gaultier",
  "Jo Malone London",
  "Kilian Paris",
  "Lattafa",
  "Le Labo",
  "Maison Crivelli",
  "Maison Francis Kurkdjian",
  "Maison Margiela",
  "Mancera",
  "Montale",
  "Montblanc",
  "Moschino",
  "Narciso Rodriguez",
  "Nishane",
  "Paco Rabanne",
  "Parfums de Marly",
  "Penhaligon's",
  "Prada",
  "Ralph Lauren",
  "Rasasi",
  "Roberto Cavalli",
  "Roja Parfums",
  "Serge Lutens",
  "Swiss Arabian",
  "Tiziana Terenzi",
  "Tom Ford",
  "Valentino",
  "Versace",
  "Viktor&Rolf",
  "Xerjoff",
  "Yves Saint Laurent",
  "Zimaya",
];

const ACCORD_CATEGORIES = [
  { id: "all", label: "All Accords" },
  { id: "popular", label: "★ Popular" },
  { id: "woody", label: "🪵 Woody & Smoky" },
  { id: "fresh", label: "🌊 Fresh & Aquatic" },
  { id: "spicy", label: "🔥 Warm & Spicy" },
  { id: "sweet", label: "🍯 Sweet & Gourmand" },
  { id: "floral", label: "🌸 Floral & Musky" },
];

const PRESET_ACCORDS = [
  // Woody & Smoky
  { name: "Woody", color: "#8B5A2B", pct: 85, category: "woody", popular: true },
  { name: "Smoky", color: "#5D6D7E", pct: 60, category: "woody", popular: false },
  { name: "Oud", color: "#3F292B", pct: 90, category: "woody", popular: true },
  { name: "Leather", color: "#6E2C00", pct: 65, category: "woody", popular: true },
  { name: "Tobacco", color: "#8B4513", pct: 80, category: "woody", popular: true },
  { name: "Earthy", color: "#556B2F", pct: 55, category: "woody", popular: false },
  { name: "Mossy", color: "#4A5D4E", pct: 50, category: "woody", popular: false },
  { name: "Patchouli", color: "#6B4423", pct: 65, category: "woody", popular: false },

  // Fresh & Aquatic
  { name: "Fresh", color: "#2E86AB", pct: 75, category: "fresh", popular: true },
  { name: "Citrus", color: "#D4AF37", pct: 75, category: "fresh", popular: true },
  { name: "Aquatic", color: "#3A86C8", pct: 70, category: "fresh", popular: true },
  { name: "Marine", color: "#1F618D", pct: 65, category: "fresh", popular: false },
  { name: "Aromatic", color: "#4A7C59", pct: 65, category: "fresh", popular: true },
  { name: "Green", color: "#2E7D32", pct: 60, category: "fresh", popular: false },
  { name: "Salty", color: "#7F8C8D", pct: 45, category: "fresh", popular: false },

  // Warm & Spicy
  { name: "Warm Spicy", color: "#C0392B", pct: 80, category: "spicy", popular: true },
  { name: "Fresh Spicy", color: "#D35400", pct: 65, category: "spicy", popular: false },
  { name: "Amber", color: "#C68B59", pct: 70, category: "spicy", popular: true },
  { name: "Balsamic", color: "#935116", pct: 60, category: "spicy", popular: false },
  { name: "Cinnamon", color: "#BA4A00", pct: 65, category: "spicy", popular: false },
  { name: "Resinous", color: "#784212", pct: 55, category: "spicy", popular: false },

  // Sweet & Gourmand
  { name: "Sweet", color: "#AF7AC5", pct: 70, category: "sweet", popular: true },
  { name: "Vanilla", color: "#E0A96D", pct: 75, category: "sweet", popular: true },
  { name: "Boozy", color: "#922B21", pct: 70, category: "sweet", popular: false },
  { name: "Gourmand", color: "#A04000", pct: 65, category: "sweet", popular: false },
  { name: "Coffee", color: "#4E342E", pct: 60, category: "sweet", popular: false },
  { name: "Cacao", color: "#5D4037", pct: 60, category: "sweet", popular: false },
  { name: "Honey", color: "#D4AC0D", pct: 55, category: "sweet", popular: false },
  { name: "Fruity", color: "#D97736", pct: 70, category: "sweet", popular: true },

  // Floral & Musky
  { name: "Floral", color: "#C25975", pct: 65, category: "floral", popular: true },
  { name: "White Floral", color: "#E8A598", pct: 60, category: "floral", popular: false },
  { name: "Rose", color: "#CD6155", pct: 65, category: "floral", popular: false },
  { name: "Iris", color: "#884EA0", pct: 55, category: "floral", popular: false },
  { name: "Lavender", color: "#7D3C98", pct: 60, category: "floral", popular: false },
  { name: "Musky", color: "#7B6D8D", pct: 60, category: "floral", popular: true },
  { name: "Powdery", color: "#9B8B7B", pct: 55, category: "floral", popular: true },
  { name: "Animalic", color: "#512E5F", pct: 45, category: "floral", popular: false },
];

function levenshteinDistance(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function brandMatchesQuery(brand, query) {
  if (!query) return true;
  const qClean = query.toLowerCase().trim().replace(/[^a-z0-9]/g, "");
  const bClean = brand.toLowerCase().trim().replace(/[^a-z0-9]/g, "");
  if (!qClean) return true;
  if (bClean.includes(qClean)) return true;
  if (brand.toLowerCase().includes(query.toLowerCase().trim())) return true;
  // Brand abbreviation / alias matching
  if (qClean === "ysl" && bClean.includes("saintlaurent")) return true;
  if (qClean === "pdm" && bClean.includes("marly")) return true;
  if (qClean === "tf" && bClean.includes("tomford")) return true;
  if (qClean === "mfk" && bClean.includes("kurkdjian")) return true;
  if (qClean === "jpg" && bClean.includes("gaultier")) return true;
  if (qClean === "adp" && bClean.includes("parma")) return true;
  if ((qClean === "dg" || qClean === "dng") && bClean.includes("gabbana")) return true;
  // Typo tolerance: e.g. "deor" -> "dior"
  if (qClean.length >= 3) {
    if (levenshteinDistance(qClean, bClean.slice(0, qClean.length + 1)) <= 1) return true;
    const words = brand.toLowerCase().split(/\s+/);
    for (const w of words) {
      if (levenshteinDistance(qClean, w) <= 1) return true;
    }
  }
  return false;
}

function normalizeAccord(item, index = 0) {
  if (!item) return null;
  if (typeof item === "string") {
    const trimmed = item.trim();
    if (!trimmed) return null;
    return {
      name: trimmed,
      percentage: Math.max(30, 95 - index * 8),
      color: getAccordColor(trimmed),
    };
  }
  if (typeof item === "object") {
    const name = String(item.name || item.title || "").trim();
    if (!name) return null;
    const percentage = typeof item.percentage === "number" ? item.percentage : 60;
    const savedColor = normalizeHexColor(item.color);
    return { name, percentage, color: savedColor || getAccordColor(name) };
  }
  return null;
}

function normalizeAccords(list) {
  if (!list) return [];
  if (typeof list === "string") {
    try {
      const parsed = JSON.parse(list);
      if (Array.isArray(parsed)) return normalizeAccords(parsed);
    } catch {
      const parts = list.split(/[,/]/).map((s) => s.trim()).filter(Boolean);
      return normalizeAccords(parts);
    }
  }
  if (Array.isArray(list)) {
    return list
      .map((item, idx) => normalizeAccord(item, idx))
      .filter(Boolean)
      .sort((a, b) => (b.percentage ?? 0) - (a.percentage ?? 0));
  }
  return [];
}

function isSeasonActive(weatherString, chip) {
  if (!weatherString) return false;
  const lower = weatherString.toLowerCase();
  if (chip === "All-Season") {
    return lower.includes("all");
  }
  return lower.includes(chip.toLowerCase());
}

function toggleSeasonInString(currentWeather = "", chip) {
  if (chip === "All-Season") {
    return currentWeather.toLowerCase().includes("all") ? "" : "All-Season";
  }

  let parts = currentWeather
    .split(/[/,]/)
    .map((s) => s.trim())
    .filter(Boolean);

  parts = parts.filter((p) => !p.toLowerCase().includes("all"));

  const idx = parts.findIndex((p) => p.toLowerCase() === chip.toLowerCase());

  if (idx >= 0) {
    parts.splice(idx, 1);
  } else {
    parts.push(chip);
  }

  return parts.join(" / ");
}

// ─── Tag Input ──────────────────────────────────────────────────────────────────
function TagInput({ label, tags = [], onChange, placeholder, onSelectNoteForImage, searchingNote }) {
  const safeTags = Array.isArray(tags) ? tags : [];
  const [inputVal, setInputVal] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [availableNotes, setAvailableNotes] = useState(() => getAvailableNoteOptions());
  const [openDirection, setOpenDirection] = useState("down");
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  // Keep available notes fresh when dropdown opens
  const refreshAvailableNotes = useCallback(() => {
    setAvailableNotes(getAvailableNoteOptions());
  }, []);

  // Intelligently calculate whether dropdown should open downwards or upwards based on viewport space
  const updateDropdownDirection = useCallback(() => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    // 250px is the maximum height of dropdown. If less than 250px below and more room above, flip up.
    if (spaceBelow < 250 && spaceAbove > spaceBelow) {
      setOpenDirection("up");
    } else {
      setOpenDirection("down");
    }
  }, []);

  // Update direction on open, modal scroll, or window resize
  useEffect(() => {
    if (!isOpen) return;
    updateDropdownDirection();
    const handleScrollOrResize = () => updateDropdownDirection();
    window.addEventListener("resize", handleScrollOrResize);
    window.addEventListener("scroll", handleScrollOrResize, true); // capture scrolls inside modal
    return () => {
      window.removeEventListener("resize", handleScrollOrResize);
      window.removeEventListener("scroll", handleScrollOrResize, true);
    };
  }, [isOpen, updateDropdownDirection]);

  // Clean click outside listener
  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const trimmedQuery = inputVal.trim().toLowerCase();

  const { filteredNotes, exactMatch } = useMemo(() => {
    if (!trimmedQuery) {
      return { filteredNotes: availableNotes.slice(0, 60), exactMatch: null };
    }

    const exact = availableNotes.find(
      (n) => n.name.toLowerCase() === trimmedQuery || n.key === trimmedQuery
    );

    const startsWith = [];
    const contains = [];

    for (const note of availableNotes) {
      const nameLower = note.name.toLowerCase();
      const keyLower = note.key;
      if (nameLower.startsWith(trimmedQuery) || keyLower.startsWith(trimmedQuery)) {
        startsWith.push(note);
      } else if (nameLower.includes(trimmedQuery) || keyLower.includes(trimmedQuery)) {
        contains.push(note);
      }
    }

    return {
      filteredNotes: [...startsWith, ...contains].slice(0, 80),
      exactMatch: exact || null,
    };
  }, [availableNotes, trimmedQuery]);

  const addSingleNote = (name) => {
    if (!name || typeof name !== "string") return;
    const formatted = formatNoteName(name.trim());
    if (!formatted) return;

    // Prevent duplicate within the same category (case-insensitive)
    if (!safeTags.some((tag) => String(tag).trim().toLowerCase() === formatted.toLowerCase())) {
      onChange([...safeTags, formatted]);
      registerCustomNote(formatted);
      refreshAvailableNotes();

      // If the note doesn't have an image, trigger the image search/finder callback
      const visual = getNoteVisual(formatted);
      if (!visual.imageUrl && onSelectNoteForImage) {
        onSelectNoteForImage(formatted);
      }
    }

    setInputVal("");
    setIsOpen(false);
  };

  const addNotesFromInput = (rawText) => {
    if (!rawText || !rawText.trim()) return;

    // Support comma-separated multiple notes, e.g. "Bergamot, Lemon, Lime"
    if (rawText.includes(",")) {
      const parts = rawText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      let currentTags = [...safeTags];
      let firstMissingImage = null;

      for (const part of parts) {
        const formatted = formatNoteName(part);
        if (formatted && !currentTags.some((t) => String(t).trim().toLowerCase() === formatted.toLowerCase())) {
          currentTags.push(formatted);
          registerCustomNote(formatted);
          const visual = getNoteVisual(formatted);
          if (!visual.imageUrl && !firstMissingImage) {
            firstMissingImage = formatted;
          }
        }
      }
      onChange(currentTags);
      refreshAvailableNotes();
      setInputVal("");
      setIsOpen(false);

      if (firstMissingImage && onSelectNoteForImage) {
        onSelectNoteForImage(firstMissingImage);
      }
      return;
    }

    const trimmed = rawText.trim();
    if (exactMatch) {
      addSingleNote(exactMatch.name);
    } else if (filteredNotes.length === 1 && filteredNotes[0].name.toLowerCase() === trimmed.toLowerCase()) {
      addSingleNote(filteredNotes[0].name);
    } else {
      addSingleNote(trimmed);
    }
  };

  const removeTag = (tagToRemove) => {
    onChange(safeTags.filter((t) => t !== tagToRemove));
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      addNotesFromInput(inputVal);
    } else if (e.key === "Backspace" && !inputVal && safeTags.length > 0) {
      removeTag(safeTags[safeTags.length - 1]);
    } else if (e.key === "Escape") {
      setIsOpen(false);
    }
  };

  const formattedCustomName = inputVal.trim() ? formatNoteName(inputVal.trim()) : "";
  const isCustomNote = trimmedQuery && !exactMatch;

  return (
    <div ref={containerRef} className={`relative transition-all duration-150 ${isOpen ? "z-40" : "z-10"} focus-within:z-40`}>
      <label className="block uppercase tracking-wider text-[11px] text-[#8e8a82] mb-1.5 font-medium">{label}</label>
      <div className={`relative min-h-[40px] flex flex-wrap items-center gap-1.5 bg-[#11110f] border ${isOpen ? "border-[#c6a15b]" : "border-white/15"} px-2.5 py-2 rounded-xl focus-within:border-[#c6a15b] transition-colors`}>
        {safeTags.map((tag) => {
          const visual = getNoteVisual(tag);
          const hasImage = Boolean(visual.imageUrl);
          const isSearchingThis = searchingNote === tag;

          return (
            <span
              key={tag}
              className={`inline-flex items-center gap-1.5 border text-[#f4efe6] text-[11px] pl-2 pr-2 py-1 rounded-full transition-all ${
                hasImage
                  ? "bg-[#c6a15b]/15 border-[#c6a15b]/35 hover:border-[#c6a15b]"
                  : "bg-amber-500/15 border-amber-500/40 hover:border-amber-400 hover:bg-amber-500/20"
              }`}
            >
              {hasImage ? (
                <>
                  <img
                    src={visual.imageUrl}
                    alt=""
                    className="w-4 h-4 rounded-full object-cover shrink-0 cursor-pointer hover:ring-1 hover:ring-[#c6a15b]"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onSelectNoteForImage && onSelectNoteForImage(tag);
                    }}
                    title="Click to view or change image"
                  />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onSelectNoteForImage && onSelectNoteForImage(tag);
                    }}
                    className="hover:text-[#c6a15b] transition-colors cursor-pointer text-left font-normal"
                    title="Click to change photo in shared library"
                  >
                    {tag}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onSelectNoteForImage && onSelectNoteForImage(tag);
                  }}
                  className="inline-flex items-center gap-1.5 text-left font-normal transition-colors cursor-pointer text-amber-200 hover:text-amber-100"
                  title="Click to find image"
                >
                  {isSearchingThis ? (
                    <Loader2 size={11} className="animate-spin text-amber-300 shrink-0" />
                  ) : (
                    <span className="w-4 h-4 rounded-full bg-amber-500/30 text-amber-300 flex items-center justify-center text-[10px] shrink-0 font-bold" aria-hidden="true">
                      📷
                    </span>
                  )}
                  <span className="font-medium text-[#f4efe6]">{tag}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/25 text-amber-300 font-semibold border border-amber-500/30">
                    {isSearchingThis ? "Searching..." : "+ Find Image"}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  removeTag(tag);
                }}
                className="text-[#8e8a82] hover:text-[#d8c08a] cursor-pointer transition-colors ml-0.5 p-0.5 hover:bg-white/10 rounded-full"
                title="Remove note"
              >
                <X size={10} />
              </button>
            </span>
          );
        })}
        <input
          ref={inputRef}
          type="text"
          value={inputVal}
          onChange={(e) => {
            setInputVal(e.target.value);
            setIsOpen(true);
            updateDropdownDirection();
          }}
          onFocus={() => {
            refreshAvailableNotes();
            setIsOpen(true);
            updateDropdownDirection();
          }}
          onKeyDown={handleKeyDown}
          placeholder={safeTags.length === 0 ? placeholder : "Type note or comma-separate..."}
          className="flex-1 min-w-[140px] bg-transparent text-xs text-[#f4efe6] outline-none placeholder-[#8e8a82]"
        />

        {isOpen && (
          <div
            className={`absolute left-0 right-0 z-50 max-h-[250px] overflow-y-auto rounded-xl border border-white/20 bg-[#171715] p-1.5 shadow-[0_20px_45px_rgba(0,0,0,0.9)] space-y-0.5 backdrop-blur-md ${
              openDirection === "up" ? "bottom-full mb-1.5" : "top-full mt-1.5"
            }`}
          >
            {/* Header info bar */}
            <div className="px-2.5 py-1 text-[10px] uppercase tracking-wider text-[#8e8a82] bg-black/40 rounded-lg flex items-center justify-between mb-1">
              <span>{trimmedQuery ? `Matches (${filteredNotes.length})` : `Popular Fragrance Notes (${filteredNotes.length})`}</span>
              <span className="text-[#c6a15b] font-normal lowercase">{openDirection === "up" ? "↑ opens above" : ""}</span>
            </div>

            {/* Custom Note Option when typed note isn't an exact match */}
            {isCustomNote && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => addSingleNote(formattedCustomName)}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[#c6a15b] hover:bg-[#c6a15b]/15 border border-[#c6a15b]/30 bg-[#c6a15b]/5 transition-colors cursor-pointer mb-1"
              >
                <Plus size={13} className="shrink-0 text-[#c6a15b]" />
                <span className="truncate">
                  Add <strong className="text-[#f4efe6]">"{formattedCustomName}"</strong> as a new note
                </span>
              </button>
            )}

            {/* Filtered Library Suggestions */}
            {filteredNotes.length > 0 ? (
              filteredNotes.map((note) => {
                const visual = getNoteVisual(note.name);
                const isSelected = safeTags.some((t) => String(t).toLowerCase() === note.name.toLowerCase());
                return (
                  <button
                    key={note.key}
                    type="button"
                    disabled={isSelected}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => addSingleNote(note.name)}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                      isSelected
                        ? "opacity-40 cursor-not-allowed bg-white/5 text-[#8e8a82]"
                        : "text-[#f4efe6] hover:bg-white/10 cursor-pointer"
                    }`}
                  >
                    {visual.imageUrl ? (
                      <img src={visual.imageUrl} alt="" className="h-7 w-7 rounded-md object-cover shrink-0" />
                    ) : (
                      <span className="flex h-7 w-7 items-center justify-center rounded-md bg-white/5 text-[9px] text-[#c6a15b] shrink-0">
                        {visual.fallbackIcon}
                      </span>
                    )}
                    <span className="flex-1 truncate">{note.name}</span>
                    {isSelected && <span className="text-[10px] text-[#8e8a82] italic">added</span>}
                  </button>
                );
              })
            ) : !isCustomNote ? (
              <p className="px-3 py-2 text-[11px] text-[#8e8a82]">No matching note found in shared library.</p>
            ) : null}
          </div>
        )}
      </div>
      <p className="text-[10px] mt-1 text-[#8e8a82]">
        Search shared note library or press Enter/comma to add custom notes. Click × to remove.
      </p>
    </div>
  );
}

// ─── Brand Autocomplete / Combobox ──────────────────────────────────────────────
function BrandAutocompleteInput({ value, onChange, existingBrands = [] }) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState(value || "");
  const [prevValue, setPrevValue] = useState(value);
  const wrapperRef = useRef(null);
  const inputRef = useRef(null);

  if (prevValue !== value) {
    setPrevValue(value);
    setQuery(value || "");
  }

  const allBrands = useMemo(() => {
    const set = new Set([...POPULAR_BRANDS, ...existingBrands.filter(Boolean)]);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [existingBrands]);

  const filteredBrands = useMemo(() => {
    if (!query || !query.trim()) return allBrands;
    return allBrands.filter((b) => brandMatchesQuery(b, query));
  }, [allBrands, query]);

  useEffect(() => {
    function handleClickOutside(e) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelect = (brandName) => {
    setQuery(brandName);
    onChange(brandName);
    setIsOpen(false);
  };

  const handleInputChange = (e) => {
    const val = e.target.value;
    setQuery(val);
    onChange(val);
    if (!isOpen) setIsOpen(true);
  };

  const exactMatch = allBrands.some(
    (b) => b.toLowerCase().trim() === query.toLowerCase().trim()
  );

  return (
    <div ref={wrapperRef} className="relative w-full">
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={handleInputChange}
          onFocus={() => setIsOpen(true)}
          placeholder="e.g. Creed / Dior / Tom Ford (or type custom)"
          className="w-full rounded-xl bg-[#11110f] border border-white/15 px-3 py-2.5 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none pr-16"
        />
        <div className="absolute right-2 flex items-center gap-1">
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                onChange("");
                inputRef.current?.focus();
              }}
              className="p-1 text-[#8e8a82] hover:text-[#f4efe6] cursor-pointer"
              title="Clear brand"
            >
              <X size={12} />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsOpen((prev) => !prev)}
            className="p-1 text-[#8e8a82] hover:text-[#c6a15b] transition-colors cursor-pointer"
            title="Toggle brand dropdown list"
          >
            {isOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
        </div>
      </div>

      {isOpen && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-40 max-h-60 overflow-y-auto bg-[#171715] border border-white/20 shadow-2xl rounded-xl py-1 text-xs divide-y divide-white/5">
          <div className="px-3 py-1.5 text-[10px] uppercase tracking-wider text-[#8e8a82] bg-black/40 flex items-center justify-between">
            <span>Popular Brands ({filteredBrands.length})</span>
            {query && <span className="text-[#c6a15b] lowercase">matches "{query}"</span>}
          </div>

          <div className="py-1">
            {filteredBrands.length > 0 ? (
              filteredBrands.map((b) => {
                const isCurrent = (value || "").toLowerCase().trim() === b.toLowerCase().trim();
                return (
                  <button
                    key={b}
                    type="button"
                    onClick={() => handleSelect(b)}
                    className={`w-full text-left px-3 py-2 flex items-center justify-between hover:bg-[#c6a15b]/20 hover:text-[#c6a15b] transition cursor-pointer ${isCurrent ? "bg-[#c6a15b]/15 text-[#c6a15b] font-semibold" : "text-[#f4efe6]"
                      }`}
                  >
                    <span>{b}</span>
                    {isCurrent && <span className="text-[10px] text-[#c6a15b] font-semibold">✓ Selected</span>}
                  </button>
                );
              })
            ) : (
              <div className="px-3 py-2.5 text-[#8e8a82] italic text-[11px]">
                No brand matches "{query}". Select below to use as a new custom brand.
              </div>
            )}
          </div>

          {query.trim() && !exactMatch && (
            <button
              type="button"
              onClick={() => handleSelect(query.trim())}
              className="w-full text-left px-3 py-2.5 bg-black/50 text-[#c6a15b] hover:bg-[#c6a15b]/20 cursor-pointer flex items-center gap-1.5 font-medium transition"
            >
              <span>+ Use custom brand:</span>
              <span className="italic font-bold underline">"{query.trim()}"</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Fragrance Name Input with Catalog Match Suggestions ────────────────────────
function FragranceNameInput({ value, onChange, onSelectCatalogPerfume }) {
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef(null);

  const suggestions = useMemo(() => {
    if (!value || value.trim().length < 2) return [];
    const q = value.toLowerCase().trim().replace(/[^a-z0-9]/g, "");
    return KNOWN_PERFUMES.filter((p) => {
      const nameMatch = p.name.toLowerCase().replace(/[^a-z0-9]/g, "").includes(q);
      const matchesMatch = (p.matches || []).some((m) => m.toLowerCase().replace(/[^a-z0-9]/g, "").includes(q));
      return nameMatch || matchesMatch;
    }).slice(0, 6);
  }, [value]);

  useEffect(() => {
    function handleClickOutside(e) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div ref={wrapperRef} className="relative w-full">
      <input
        type="text"
        required
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setIsOpen(true);
        }}
        onFocus={() => setIsOpen(true)}
        placeholder="e.g. Aventus / Sauvage / 1 Million"
        className="w-full rounded-xl bg-[#11110f] border border-white/15 px-3 py-2.5 text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none"
      />
      {isOpen && suggestions.length > 0 && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-40 max-h-56 overflow-y-auto bg-[#171715] border border-white/20 shadow-2xl rounded-xl py-1 text-xs divide-y divide-white/5">
          <div className="px-3 py-1 text-[10px] uppercase tracking-wider text-[#8e8a82] bg-black/40">
            Catalog Matches (Click to auto-fill)
          </div>
          {suggestions.map((p) => (
            <button
              key={p.name}
              type="button"
              onClick={() => {
                onSelectCatalogPerfume(p);
                setIsOpen(false);
              }}
              className="w-full text-left px-3 py-2 hover:bg-[#c6a15b]/20 hover:text-[#c6a15b] transition cursor-pointer flex items-center justify-between"
            >
              <div>
                <span className="text-[#f4efe6] font-medium">{p.name}</span>
                {p.brand && <span className="text-[10px] text-[#8e8a82] ml-2">({p.brand})</span>}
              </div>
              <span className="text-[10px] text-[#c6a15b] flex items-center gap-1 font-medium">
                <Check size={11} /> Auto-fill
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Accord Row ─────────────────────────────────────────────────────────────────
function AccordRow({ accord, index, onChange, onRemove }) {
  const safeAccord = typeof accord === "object" && accord !== null
    ? accord
    : { name: String(accord || ""), percentage: 60, color: getAccordColor(accord) };
  const resolvedColor = normalizeHexColor(safeAccord.color) || getAccordColor(safeAccord.name);

  return (
    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 bg-[#171715] border border-white/5 p-2.5 rounded-xl transition-all duration-200">
      <div className="flex items-center gap-1.5 shrink-0">
        <input
          type="color"
          value={resolvedColor}
          onChange={(e) => onChange(index, "color", e.target.value.toLowerCase())}
          className="w-7 h-7 rounded-lg cursor-pointer border-0 bg-transparent p-0 shrink-0"
          title="Accord bar colour"
        />
        <input
          type="text"
          value={safeAccord.color ?? resolvedColor}
          onChange={(e) => onChange(index, "color", e.target.value)}
          placeholder="#705044"
          aria-label="Accord hex colour"
          maxLength={7}
          className="w-[74px] bg-[#11110f] border border-white/15 px-1.5 py-1 text-[10px] font-mono text-[#c5c1b9] focus:border-[#c6a15b] focus:outline-none rounded-md"
        />
      </div>
      <input
        type="text"
        value={safeAccord.name || ""}
        onChange={(e) => onChange(index, "name", e.target.value)}
        placeholder="e.g. Tobacco / Amber"
        className="flex-1 bg-[#11110f] border border-white/15 px-2.5 py-1.5 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none rounded-lg min-w-[80px]"
      />
      <div className="flex items-center gap-2 shrink-0">
        <input
          type="range"
          min={1}
          max={100}
          step={1}
          value={safeAccord.percentage ?? 50}
          onChange={(e) => onChange(index, "percentage", Math.max(1, Math.min(100, Number(e.target.value))))}
          className="w-20 sm:w-28 accent-[#c6a15b] cursor-pointer"
        />
        <span className="text-[11px] text-[#c6a15b] font-mono font-bold w-10 text-right tabular-nums select-none" title="Display weight only, not a measured percentage">
          {safeAccord.percentage ?? 50} wt
        </span>
        <button
          type="button"
          onClick={() => onRemove(index)}
          className="text-[#8e8a82] hover:text-[#d8c08a] p-1.5 hover:bg-white/10 rounded-lg transition cursor-pointer shrink-0 ml-1"
          title="Remove accord"
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}

// ─── When To Wear Sliders ───────────────────────────────────────────────────────
function WhenToWearSliders({ values, onChange }) {
  const slots = [
    { key: "winter", label: "❄️ Winter" },
    { key: "spring", label: "🌸 Spring" },
    { key: "summer", label: "☀️ Summer" },
    { key: "fall", label: "🍂 Fall / Autumn" },
    { key: "day", label: "🌤 Day" },
    { key: "night", label: "🌙 Night" },
  ];

  const presets = [
    {
      label: "✨ All-Season Daily",
      desc: "Balanced for any day & weather",
      data: { winter: 75, spring: 80, summer: 70, fall: 75, day: 85, night: 70 },
    },
    {
      label: "❄️ Winter / Night Beast",
      desc: "Warm, spicy, evening wear",
      data: { winter: 95, spring: 40, summer: 15, fall: 85, day: 35, night: 95 },
    },
    {
      label: "☀️ Summer / Fresh Day",
      desc: "Bright, aquatic, office / gym",
      data: { winter: 20, spring: 85, summer: 95, fall: 35, day: 95, night: 40 },
    },
    {
      label: "🌙 Date Night / Clubbing",
      desc: "Sensual, loud, projection wear",
      data: { winter: 85, spring: 55, summer: 30, fall: 90, day: 25, night: 95 },
    },
  ];

  const applyPreset = (presetData) => {
    onChange({ ...values, ...presetData });
  };

  const toggleSlot = (key) => {
    const current = values[key] ?? 50;
    const nextVal = current >= 60 ? 20 : 85;
    onChange({ ...values, [key]: nextVal });
  };

  return (
    <div className="space-y-4">
      {/* 1-Click Quick Presets */}
      <div>
        <span className="block text-[10px] uppercase tracking-wider text-[#8e8a82] mb-1.5 font-medium">
          Quick 1-Click Presets:
        </span>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {presets.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => applyPreset(p.data)}
              className="px-2.5 py-2 text-left bg-white/5 hover:bg-[#c6a15b]/15 border border-white/10 hover:border-[#c6a15b]/40 rounded-xl transition cursor-pointer group"
            >
              <div className="text-[11px] font-medium text-[#f4efe6] group-hover:text-[#c6a15b]">
                {p.label}
              </div>
              <div className="text-[9px] text-[#8e8a82] truncate">{p.desc}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Clickable Season / Time Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {slots.map(({ key, label }) => {
          const val = values[key] ?? 50;
          const isHigh = val >= 60;
          return (
            <div
              key={key}
              className={`p-2.5 rounded-xl border transition-colors ${isHigh
                  ? "bg-[#c6a15b]/10 border-[#c6a15b]/40"
                  : "bg-[#11110f] border-white/10"
                }`}
            >
              <div className="flex items-center justify-between mb-2">
                <button
                  type="button"
                  onClick={() => toggleSlot(key)}
                  className="text-[11px] font-medium hover:text-[#c6a15b] cursor-pointer flex items-center gap-1.5"
                  title="Click to toggle active / subtle"
                >
                  <span>{label}</span>
                  <span
                    className={`text-[9px] px-1.5 py-0.5 rounded-full font-semibold ${isHigh
                        ? "bg-[#c6a15b] text-[#11110f]"
                        : "bg-white/10 text-[#8e8a82]"
                      }`}
                  >
                    {isHigh ? "Active" : "Subtle"}
                  </span>
                </button>
                <span className="text-[11px] text-[#c6a15b] font-semibold">
                  {val}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={val}
                onChange={(e) =>
                  onChange({ ...values, [key]: Number(e.target.value) })
                }
                className="w-full accent-[#c6a15b] cursor-pointer"
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Fragrance Note Image Finder & Auto-Search Modal ─────────────────────────────
function NoteImageFinder({ noteName, token, onClose, onImageSaved }) {
  const [searchQuery, setSearchQuery] = useState(noteName || "");
  const [prevNoteName, setPrevNoteName] = useState(noteName);
  const [isSearching, setIsSearching] = useState(false);

  if (prevNoteName !== noteName) {
    setPrevNoteName(noteName);
    setSearchQuery(noteName || "");
  }
  const [candidates, setCandidates] = useState([]);
  const [provider, setProvider] = useState("");
  const [searchError, setSearchError] = useState("");
  const [savingCandidateId, setSavingCandidateId] = useState(null);
  const [uploadError, setUploadError] = useState("");

  // Close modal on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const executeSearch = useCallback(async (queryText) => {
    if (!queryText || !queryText.trim()) return;
    setIsSearching(true);
    setSearchError("");
    try {
      const res = await searchAdminNoteImages(token, noteName, queryText.trim());
      setCandidates(res.candidates || []);
      setProvider(res.provider || "");
      if (!res.candidates || res.candidates.length === 0) {
        setSearchError(`No candidate photos found for "${queryText}". Try a simpler query (e.g. "${noteName} plant / fruit") or upload an image manually.`);
      }
    } catch (err) {
      setSearchError(err.message || "Failed to search images for note.");
    } finally {
      setIsSearching(false);
    }
  }, [noteName, token]);

  useEffect(() => {
    if (!noteName) return;
    const timer = setTimeout(() => {
      executeSearch(noteName);
    }, 0);
    return () => clearTimeout(timer);
  }, [noteName, executeSearch]);

  const handleSelectCandidate = async (cand) => {
    setSavingCandidateId(cand.id);
    setUploadError("");
    try {
      const res = await saveAdminNoteImage(token, {
        noteName,
        imageUrl: cand.fullUrl,
        source: cand.source || provider,
      });
      if (res.note) {
        onImageSaved(res.note);
      }
    } catch (err) {
      setUploadError(err.message || "Failed to save selected note photo.");
    } finally {
      setSavingCandidateId(null);
    }
  };

  const handleManualUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setUploadError("Please select a valid image file (JPG, PNG, WEBP, AVIF).");
      return;
    }
    setSavingCandidateId("manual");
    setUploadError("");
    try {
      const reader = new FileReader();
      const base64Data = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("Failed to read file"));
        reader.readAsDataURL(file);
      });

      const res = await saveAdminNoteImage(token, {
        noteName,
        imageBase64: base64Data,
        filename: file.name,
        source: "manual",
      });
      if (res.note) {
        onImageSaved(res.note);
      }
    } catch (err) {
      setUploadError(err.message || "Failed to upload manual image.");
    } finally {
      setSavingCandidateId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md overflow-y-auto animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="relative w-full max-w-3xl bg-[#171715] border border-[#c6a15b]/40 p-5 sm:p-6 text-xs rounded-2xl shadow-[0_25px_60px_-15px_rgba(0,0,0,0.95)] max-h-[90vh] flex flex-col my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header bar */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3 mb-3 shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm sm:text-base font-semibold text-[#f4efe6] flex items-center gap-2">
              <span className="text-lg">🖼️</span>
              Select Image for <strong className="text-[#c6a15b]">"{noteName}"</strong>
            </span>
            <span className="text-[10px] px-2 py-0.5 bg-[#c6a15b]/15 text-[#c6a15b] rounded-full border border-[#c6a15b]/30 font-medium">
              Shared Note Library
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#8e8a82] hover:text-[#f4efe6] hover:bg-white/10 p-1.5 rounded-full transition cursor-pointer"
            title="Close (Esc)"
          >
            <X size={16} />
          </button>
        </div>

        {/* Query Bar & Controls */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 mb-2 shrink-0">
          <div className="relative flex-1">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  executeSearch(searchQuery);
                }
              }}
              placeholder={`Search keywords (e.g. ${noteName} fruit / flower)`}
              className="w-full rounded-xl bg-[#11110f] border border-white/15 px-3 py-2 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none placeholder-[#8e8a82]"
            />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => executeSearch(searchQuery)}
              disabled={isSearching}
              className="px-3.5 py-2 text-xs font-semibold text-[#11110f] bg-[#c6a15b] hover:bg-[#d6b16b] rounded-xl transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
            >
              {isSearching ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}
              <span>Search Again</span>
            </button>
            <label className="px-3 py-2 text-xs font-medium text-[#c6a15b] bg-[#c6a15b]/10 hover:bg-[#c6a15b]/20 border border-[#c6a15b]/30 rounded-xl transition cursor-pointer flex items-center gap-1.5">
              {savingCandidateId === "manual" ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
              <span>Upload Manually</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleManualUpload}
                disabled={Boolean(savingCandidateId)}
              />
            </label>
          </div>
        </div>

        {/* Provider Info Banner */}
        <div className="flex items-center justify-between text-[11px] text-[#8e8a82] px-0.5 pb-2.5 border-b border-white/5 mb-3 shrink-0">
          <span>
            {provider ? <>Provider: <span className="text-[#c6a15b]">{provider}</span></> : "Searching candidates..."}
          </span>
          <span className="text-[10px]">
            Click any photo to assign it permanently across all perfumes
          </span>
        </div>

        {/* Scrollable Content Area */}
        <div className="overflow-y-auto flex-1 pr-1 space-y-3 min-h-[220px]">
          {uploadError && (
            <div className="p-3 rounded-xl bg-[#1a1612] border border-[#b8845a]/40 text-xs text-[#eadbc8]">
              {uploadError}
            </div>
          )}

          {searchError && (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-200 flex items-center justify-between gap-3">
              <span>{searchError}</span>
              <button
                type="button"
                onClick={() => executeSearch(searchQuery)}
                className="px-3 py-1 text-[11px] font-medium bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 rounded-lg transition shrink-0 cursor-pointer"
              >
                Retry Search
              </button>
            </div>
          )}

          {isSearching && (
            <div className="py-14 flex flex-col items-center justify-center gap-2.5 text-xs text-[#8e8a82]">
              <Loader2 size={26} className="animate-spin text-[#c6a15b]" />
              <span className="text-sm text-[#f4efe6] font-medium">Searching high-quality photos for "{searchQuery || noteName}"...</span>
              <span className="text-[11px] text-[#8e8a82]">Querying botanical library</span>
            </div>
          )}

          {!isSearching && candidates.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {candidates.map((cand) => {
                const isSavingThis = savingCandidateId === cand.id;
                return (
                  <div
                    key={cand.id}
                    className="group relative rounded-xl overflow-hidden border border-white/10 hover:border-[#c6a15b] bg-[#141412] transition-all flex flex-col cursor-pointer shadow-md"
                    onClick={() => !savingCandidateId && handleSelectCandidate(cand)}
                  >
                    <div className="aspect-square w-full relative overflow-hidden bg-black/40">
                      <img
                        src={cand.previewUrl}
                        alt={cand.title}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        loading="lazy"
                      />
                      {isSavingThis && (
                        <div className="absolute inset-0 bg-black/85 flex flex-col items-center justify-center gap-1.5 text-xs text-[#c6a15b]">
                          <Loader2 size={20} className="animate-spin" />
                          <span className="font-medium text-[11px]">Saving...</span>
                        </div>
                      )}
                      {cand.photographer && (
                        <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/70 text-[9px] text-[#c5c1b9] max-w-[90%] truncate">
                          © {cand.photographer}
                        </span>
                      )}
                    </div>
                    <div className="p-2 flex flex-col justify-between flex-1 gap-1.5 bg-[#171715]">
                      <span className="text-[10px] text-[#c5c1b9] truncate group-hover:text-[#f4efe6]" title={cand.title}>
                        {cand.title}
                      </span>
                      <button
                        type="button"
                        disabled={Boolean(savingCandidateId)}
                        className="w-full py-1 text-[11px] font-medium rounded-lg bg-[#c6a15b]/15 text-[#c6a15b] group-hover:bg-[#c6a15b] group-hover:text-[#11110f] transition cursor-pointer"
                      >
                        Select Image
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Collapsible Section ────────────────────────────────────────────────────────
function CollapsibleSection({ title, subtitle, children, defaultOpen = false, badge, isOpen, onToggle, className = "" }) {
  const [localOpen, setLocalOpen] = useState(defaultOpen);
  const open = isOpen !== undefined ? isOpen : localOpen;
  const toggle = () => {
    if (onToggle) onToggle(!open);
    else setLocalOpen(!open);
  };

  return (
    <div
      className={`border border-white/10 rounded-2xl transition-all ${
        open ? "overflow-visible relative z-10 focus-within:z-30" : "overflow-hidden"
      } ${className}`}
    >
      <button
        type="button"
        onClick={toggle}
        className={`w-full flex items-center justify-between px-4 py-3 bg-[#141412] hover:bg-[#1a1a17] transition cursor-pointer text-left ${
          open ? "rounded-t-2xl" : "rounded-2xl"
        }`}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#c6a15b]">{title}</span>
          {badge && <span className="text-[10px] px-2 py-0.5 bg-[#c6a15b]/20 text-[#c6a15b] rounded-full font-medium">{badge}</span>}
          {subtitle && <span className="text-[10px] text-[#8e8a82] hidden sm:inline">{subtitle}</span>}
        </div>
        {open ? <ChevronUp size={14} className="text-[#8e8a82] shrink-0" /> : <ChevronDown size={14} className="text-[#8e8a82] shrink-0" />}
      </button>
      {open && <div className="px-4 py-4 bg-[#141412] space-y-4 rounded-b-2xl">{children}</div>}
    </div>
  );
}

export default function AdminProducts() {
  const { token } = useAuth();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);

  useEffect(() => {
    let ignore = false;
    async function loadData() {
      try {
        const [data, notes] = await Promise.all([
          fetchAdminProducts(token),
          fetchAdminNotes(token).catch((e) => {
            console.warn("Could not load shared notes:", e.message);
            return [];
          }),
        ]);
        if (!ignore) {
          setProducts(data);
          if (Array.isArray(notes) && notes.length > 0) {
            registerAllCustomNotes(notes);
          }
          setError("");
        }
      } catch (err) {
        if (!ignore) {
          setError(err.message || "Failed to load products");
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    }

    if (token) {
      loadData();
    }

    return () => {
      ignore = true;
    };
  }, [token]);


  const handleOpenAdd = () => {
    setEditingProduct(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (product) => {
    setEditingProduct(product);
    setModalOpen(true);
  };

  const handleDelete = async (id, name) => {
    if (!window.confirm(`Are you sure you want to permanently delete '${name}' and all its decant variants?`)) {
      return;
    }
    try {
      await deleteAdminProduct(token, id);
      setProducts((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      alert(err.message || "Failed to delete product");
    }
  };

  const handleModalSave = async (productData) => {
    try {
      if (editingProduct) {
        const res = await updateAdminProduct(token, editingProduct.id, productData);
        setProducts((prev) =>
          prev.map((p) => (p.id === editingProduct.id ? res.product : p))
        );
      } else {
        const res = await createAdminProduct(token, productData);
        setProducts((prev) => [res.product, ...prev]);
      }
      setModalOpen(false);
    } catch (err) {
      alert(err.message || "Failed to save product");
    }
  };

  const placeholderCount = products.filter((p) => Boolean(p.is_placeholder)).length;

  // Filtered Products
  const filteredProducts = products.filter((p) => {
    const matchesSearch =
      search === "" ||
      p.name?.toLowerCase().includes(search.toLowerCase()) ||
      p.brand?.toLowerCase().includes(search.toLowerCase());
    const matchesCategory =
      selectedCategory === "All" ||
      (selectedCategory === "Placeholder"
        ? Boolean(p.is_placeholder)
        : p.category?.toLowerCase() === selectedCategory.toLowerCase());
    return matchesSearch && matchesCategory;
  });

  return (
    <div className="space-y-8 max-w-7xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.25em] text-[#c6a15b]">
            Fragrance Inventory
          </p>
          <h1 className="font-display text-3xl sm:text-4xl text-[#f4efe6] mt-1">
            Perfumes & Decant Stock
          </h1>
          <p className="text-xs text-[#8e8a82] mt-1">
            Manage your master bottle catalog, atomizer sizes (2ml, 5ml, 10ml), prices, and stock counts.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenAdd}
          className="rounded-2xl inline-flex items-center gap-2 border border-[#c6a15b] bg-[#c6a15b] px-6 py-3 text-xs uppercase tracking-wider font-semibold text-[#11110f] hover:bg-[#d8c08a] transition cursor-pointer shadow-md"
        >
          <Plus size={16} /> Add Fragrance
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row gap-4 justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            size={16}
            className="absolute left-4 top-1/2 -translate-y-1/2 text-[#8e8a82]"
          />
          <input
            type="search"
            placeholder="Search by perfume name or brand..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-2xl bg-[#171715] border border-white/10 pl-11 pr-4 py-3 text-xs text-[#f4efe6] placeholder-[#8e8a82] focus:border-[#c6a15b] focus:outline-none transition"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {["All", ...CATEGORIES].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`rounded-xl px-4 py-2.5 text-xs uppercase tracking-wider font-medium transition cursor-pointer border ${selectedCategory === cat
                ? "border-[#c6a15b] bg-[#c6a15b] text-[#11110f] font-semibold shadow-sm"
                : "border-white/10 bg-[#171715] text-[#c5c1b9] hover:border-white/20"
                }`}
            >
              {cat}
            </button>
          ))}
          {placeholderCount > 0 && (
            <button
              type="button"
              onClick={() => setSelectedCategory("Placeholder")}
              className={`rounded-xl px-4 py-2.5 text-xs uppercase tracking-wider font-medium transition cursor-pointer border ${selectedCategory === "Placeholder"
                ? "border-amber-400 bg-amber-500/20 text-amber-200 font-semibold shadow-sm"
                : "border-amber-500/35 bg-amber-500/10 text-amber-300 hover:border-amber-400/70"
                }`}
            >
              Needs Review ({placeholderCount})
            </button>
          )}
        </div>
      </div>

      {/* Products Table */}
      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#c6a15b] border-t-transparent mb-3" />
          <p className="text-xs uppercase tracking-wider text-[#8e8a82]">
            Loading fragrances...
          </p>
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-[#b8845a]/40 bg-[#1a1612] p-6 text-center text-sm text-[#eadbc8]">
          <p>{error}</p>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#171715] p-12 text-center text-[#8e8a82]">
          <Package size={36} strokeWidth={1.2} className="mx-auto text-[#c6a15b] mb-3" />
          <p className="text-sm text-[#f4efe6]">No perfumes found.</p>
        </div>
      ) : (
        <div className="rounded-2xl overflow-hidden border border-white/10 bg-[#171715] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-[#8e8a82]">
                <th className="py-4 px-4">Fragrance</th>
                <th className="py-4 px-4">Category / Brand</th>
                <th className="py-4 px-4">Gender & Type</th>
                <th className="py-4 px-4">Top Notes Preview</th>
                <th className="py-4 px-4">Decant Variants</th>
                <th className="py-4 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filteredProducts.map((p) => {
                const topNotes = Array.isArray(p.top_notes) ? p.top_notes : [];
                const variantCount = Array.isArray(p.variants) ? p.variants.length : 0;
                return (
                  <tr key={p.id} className="hover:bg-white/[0.02] transition">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        {p.image_url && <img src={p.image_url} alt={p.name} className="w-9 h-9 object-contain rounded-lg border border-white/10 bg-black/30" />}
                        <div>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(p)}
                            className="font-semibold text-[#f4efe6] hover:text-[#c6a15b] transition text-left cursor-pointer"
                          >
                            {p.name}
                          </button>
                          {p.is_placeholder && (
                            <span className="ml-2 inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-amber-300 align-middle">
                              Placeholder / Needs Review
                            </span>
                          )}
                          {p.vibe && <p className="text-[10px] text-[#8e8a82] italic mt-0.5 max-w-[180px] truncate">{p.vibe}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="text-[#c6a15b] font-medium">{p.category || "—"}</p>
                      <p className="text-[#8e8a82] text-[11px]">{p.brand || "—"}</p>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="text-[#f4efe6]">{p.gender || "—"}</p>
                      <p className="text-[#8e8a82] text-[11px]">{p.type || "—"}</p>
                    </td>
                    <td className="py-3.5 px-4 max-w-[180px]">
                      {topNotes.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {topNotes.slice(0, 3).map((n) => (
                            <span key={n} className="text-[10px] px-2 py-0.5 bg-[#c6a15b]/10 border border-[#c6a15b]/20 text-[#c6a15b] rounded-full">{n}</span>
                          ))}
                          {topNotes.length > 3 && <span className="text-[10px] text-[#8e8a82]">+{topNotes.length - 3}</span>}
                        </div>
                      ) : (
                        <span className="text-[10px] text-[#8e8a82] italic">No notes set</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-[#c5c1b9]">{variantCount > 0 ? `${variantCount} size${variantCount > 1 ? "s" : ""}` : "—"}</td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center gap-2 justify-end">
                        <a
                          href={`/product/${p.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="View on store"
                          className="p-1.5 text-[#8e8a82] hover:text-[#c6a15b] transition cursor-pointer"
                        >
                          <ExternalLink size={14} />
                        </a>
                        <button type="button" onClick={() => handleOpenEdit(p)} title="Edit fragrance" className="p-1.5 text-[#8e8a82] hover:text-[#c6a15b] transition cursor-pointer"><Edit2 size={14} /></button>
                        <button type="button" onClick={() => handleDelete(p.id, p.name)} title="Delete fragrance" className="p-1.5 text-[#8e8a82] hover:text-[#d8c08a] transition cursor-pointer"><Trash2 size={14} /></button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Product Add/Edit Modal */}
      {modalOpen && (
        <ProductModal
          key={editingProduct ? `edit-${editingProduct.id}` : "new-product"}
          product={editingProduct}
          onClose={() => setModalOpen(false)}
          onSave={handleModalSave}
          token={token}
          existingBrands={Array.from(new Set(products.map((p) => p.brand).filter(Boolean)))}
        />
      )}
    </div>
  );
}

// ─── Product Modal ──────────────────────────────────────────────────────────────
function ProductModal({ product, onClose, onSave, token, existingBrands = [] }) {
  const fileInputRef = useRef(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [saving, setSaving] = useState(false);

  // Section visibility state
  const [allExpanded, setAllExpanded] = useState(false);
  const [sectionsOpen, setSectionsOpen] = useState({
    info: true,
    notes: true,
    accords: true, // Section C is open by default
    performance: false,
    whenToWear: false,
    variants: true,
  });

  const toggleSection = (key) => {
    setSectionsOpen((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleToggleAll = () => {
    const next = !allExpanded;
    setAllExpanded(next);
    setSectionsOpen({
      info: next,
      notes: next,
      accords: next,
      performance: next,
      whenToWear: next,
      variants: next,
    });
  };

  // Basic fields
  const [formData, setFormData] = useState({
    name: product?.name || "",
    brand: product?.brand || "",
    description: product?.description || "",
    imageUrl: product?.image_url || "",
    category: product?.category || "Designer",
    gender: product?.gender || "Unisex",
    weather: product?.weather || "All-Season",
    type: product?.type || "EDP",
    fullBottlePrice: product?.full_bottle_price || "",
    isPlaceholder: Boolean(product?.is_placeholder),
  });

  const fallback = (product?.name || formData.name) ? getPerfumeProfile(product?.name || formData.name) : null;

  // Fragrance Profile fields - pre-populated from DB or catalog fallback draft
  const [topNotes, setTopNotes] = useState(() => {
    if (Array.isArray(product?.top_notes) && product.top_notes.length > 0) return product.top_notes;
    if (fallback?.topNotes?.length > 0) return fallback.topNotes;
    return [];
  });
  const [middleNotes, setMiddleNotes] = useState(() => {
    if (Array.isArray(product?.middle_notes) && product.middle_notes.length > 0) return product.middle_notes;
    if (fallback?.middleNotes?.length > 0) return fallback.middleNotes;
    return [];
  });
  const [baseNotes, setBaseNotes] = useState(() => {
    if (Array.isArray(product?.base_notes) && product.base_notes.length > 0) return product.base_notes;
    if (fallback?.baseNotes?.length > 0) return fallback.baseNotes;
    return [];
  });

  // Fragrance Note Image Finder State
  const [activeNoteForFinder, setActiveNoteForFinder] = useState(null);
  const [searchingNote, setSearchingNote] = useState(null);
  const [noteImageFinderSuccess, setNoteImageFinderSuccess] = useState("");
  const [, setNoteRefreshKey] = useState(0);

  const handleSelectNoteForImageFinder = (noteName) => {
    if (!noteName) return;
    setSearchingNote(noteName);
    setActiveNoteForFinder(noteName);
  };

  const handleNoteImageSaved = (savedNote) => {
    if (savedNote?.name && savedNote?.imageUrl) {
      updateNoteImageInRegistry(savedNote.name, savedNote.imageUrl);
    }
    setSearchingNote(null);
    setActiveNoteForFinder(null);
    setNoteRefreshKey((k) => k + 1);
    setNoteImageFinderSuccess(`Photo for "${savedNote.name}" saved permanently in shared library.`);
    setTimeout(() => setNoteImageFinderSuccess(""), 4500);
  };

  const [accords, setAccords] = useState(() => {
    let raw = [];
    if (Array.isArray(product?.accords) && product.accords.length > 0) {
      raw = product.accords;
    } else if (typeof product?.accords === "string") {
      try {
        const parsed = JSON.parse(product.accords);
        if (Array.isArray(parsed) && parsed.length > 0) raw = parsed;
      } catch {
        // Ignore invalid JSON
      }
    } else if (fallback?.accords?.length > 0) {
      raw = fallback.accords;
    }
    return normalizeAccords(raw);
  });

  const [vibe, setVibe] = useState(product?.vibe || fallback?.vibe || "");
  const [longevity, setLongevity] = useState(product?.longevity || fallback?.longevity || "8 – 10 Hours");
  const [projection, setProjection] = useState(product?.projection || fallback?.projection || "Moderate");
  const [whenToWear, setWhenToWear] = useState(() => {
    if (product?.when_to_wear && typeof product.when_to_wear === "object" && Object.keys(product.when_to_wear).length > 0) {
      return { ...WHEN_TO_WEAR_DEFAULTS, ...product.when_to_wear };
    }
    if (typeof product?.when_to_wear === "string") {
      try {
        const parsed = JSON.parse(product.when_to_wear);
        if (parsed && typeof parsed === "object" && Object.keys(parsed).length > 0) {
          return { ...WHEN_TO_WEAR_DEFAULTS, ...parsed };
        }
      } catch {
        // Ignore invalid JSON
      }
    }
    if (fallback?.whenToWear) {
      const maxVal = Math.max(...Object.values(fallback.whenToWear).filter((v) => typeof v === "number"), 1);
      const converted = {};
      for (const [k, v] of Object.entries(fallback.whenToWear)) {
        converted[k] = typeof v === "number" ? (v > 100 ? Math.round((v / maxVal) * 100) : v) : 50;
      }
      return { ...WHEN_TO_WEAR_DEFAULTS, ...converted };
    }
    return { ...WHEN_TO_WEAR_DEFAULTS };
  });

  const handleAutoFillFromCatalog = () => {
    const targetName = formData.name || product?.name;
    if (!targetName || !targetName.trim()) {
      alert("Please enter a Fragrance Name first to auto-fill its profile.");
      return;
    }
    const template = getPerfumeProfile(targetName);
    if (!template) {
      alert(`No standard template found for "${targetName}".`);
      return;
    }
    if (template.topNotes?.length) setTopNotes(template.topNotes);
    if (template.middleNotes?.length) setMiddleNotes(template.middleNotes);
    if (template.baseNotes?.length) setBaseNotes(template.baseNotes);
    if (template.accords?.length) setAccords(normalizeAccords(template.accords));
    if (template.vibe) setVibe(template.vibe);
    if (template.longevity) setLongevity(template.longevity);
    if (template.projection) setProjection(template.projection);
    if (template.whenToWear) {
      const maxVal = Math.max(...Object.values(template.whenToWear).filter((v) => typeof v === "number"), 1);
      const converted = {};
      for (const [k, v] of Object.entries(template.whenToWear)) {
        converted[k] = typeof v === "number" ? (v > 100 ? Math.round((v / maxVal) * 100) : v) : 50;
      }
      setWhenToWear({ ...WHEN_TO_WEAR_DEFAULTS, ...converted });
    }
    if (template.description) {
      setFormData((prev) => ({ ...prev, description: template.description }));
    }
  };

  const handleSelectCatalogPerfume = (template) => {
    if (!template) return;
    setFormData((prev) => ({
      ...prev,
      name: template.name || prev.name,
      brand: template.brand || prev.brand,
      description: prev.description || template.description || "",
    }));
    if (template.topNotes?.length) setTopNotes(template.topNotes);
    if (template.middleNotes?.length) setMiddleNotes(template.middleNotes);
    if (template.baseNotes?.length) setBaseNotes(template.baseNotes);
    if (template.accords?.length) setAccords(normalizeAccords(template.accords));
    if (template.vibe) setVibe(template.vibe);
    if (template.longevity) setLongevity(template.longevity);
    if (template.projection) setProjection(template.projection);
    if (template.whenToWear) {
      const maxVal = Math.max(...Object.values(template.whenToWear).filter((v) => typeof v === "number"), 1);
      const converted = {};
      for (const [k, v] of Object.entries(template.whenToWear)) {
        converted[k] = typeof v === "number" ? (v > 100 ? Math.round((v / maxVal) * 100) : v) : 50;
      }
      setWhenToWear({ ...WHEN_TO_WEAR_DEFAULTS, ...converted });
    }
  };

  // Section C Accord Filtering State
  const [accordCategory, setAccordCategory] = useState("all");
  const [accordSearch, setAccordSearch] = useState("");

  const filteredPresetAccords = useMemo(() => {
    let list = PRESET_ACCORDS;
    if (accordSearch && accordSearch.trim()) {
      const q = accordSearch.toLowerCase().trim();
      return list.filter((a) => a.name.toLowerCase().includes(q));
    }
    if (accordCategory === "popular") {
      return list.filter((a) => a.popular);
    }
    if (accordCategory !== "all") {
      return list.filter((a) => a.category === accordCategory);
    }
    return list;
  }, [accordCategory, accordSearch]);

  // Product Variants (Official Sample, Sample, Travel Spray, Full Bottle)
  const [variants, setVariants] = useState(() => {
    if (product?.variants && product.variants.length > 0) {
      return product.variants.map((v) => ({
        ...v,
        variant_type: normalizeVariantType(v.variant_type),
      }));
    }
    return [
      { variant_type: "sample", size_ml: 2, price: 349, stock: 50, active: true },
      { variant_type: "sample", size_ml: 5, price: 799, stock: 35, active: true },
      { variant_type: "travel_spray", size_ml: 10, price: 1499, stock: 20, active: true },
    ];
  });

  const [isCustomType, setIsCustomType] = useState(() =>
    product?.type ? !CONCENTRATIONS.some((c) => c.toLowerCase() === product.type.trim().toLowerCase()) : false
  );
  const [isCustomCategory, setIsCustomCategory] = useState(() =>
    product?.category ? !CATEGORIES.some((c) => c.toLowerCase() === product.category.trim().toLowerCase()) : false
  );

  // Image Upload
  const handleFileSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) { setUploadError("Please select an image file (PNG, JPG, WEBP, AVIF)"); return; }
    setUploadingImage(true); setUploadError("");
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("Failed to read image"));
        reader.readAsDataURL(file);
      });
      const optimizedDataUrl = await new Promise((resolve) => {
        const img = new window.Image();
        img.onload = () => {
          const maxDim = 1200; let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width > height) { height = Math.round((height * maxDim) / width); width = maxDim; }
            else { width = Math.round((width * maxDim) / height); height = maxDim; }
          }
          const canvas = document.createElement("canvas");
          canvas.width = width; canvas.height = height;
          canvas.getContext("2d").drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL(file.type === "image/png" ? "image/png" : "image/jpeg", 0.88));
        };
        img.onerror = () => resolve(dataUrl); img.src = dataUrl;
      });
      try {
        const res = await uploadAdminProductImage(token, optimizedDataUrl, file.name);
        setFormData((prev) => ({ ...prev, imageUrl: res?.imageUrl || optimizedDataUrl }));
      } catch { setFormData((prev) => ({ ...prev, imageUrl: optimizedDataUrl })); }
    } catch (err) { setUploadError(err.message || "Failed to process image"); }
    finally { setUploadingImage(false); if (fileInputRef.current) fileInputRef.current.value = ""; }
  };

  const handleAccordChange = (index, field, value) => {
    setAccords((prev) => {
      const copy = [...prev];
      const cur = typeof copy[index] === "object" && copy[index] !== null
        ? { ...copy[index] }
        : { name: String(copy[index] || ""), percentage: 60, color: "#c6a15b" };
      cur[field] = value;
      copy[index] = cur;
      return copy;
    });
  };

  const handleAddAccord = () => {
    const nextColor = ACCORD_COLORS[accords.length % ACCORD_COLORS.length];
    setAccords((prev) => [
      ...prev,
      { name: "", percentage: 50, color: nextColor },
    ]);
  };

  const handleRemoveAccord = (index) => {
    setAccords((prev) => prev.filter((_, i) => i !== index));
  };

  const handleVariantChange = (index, field, value) => setVariants((prev) => { const u = [...prev]; u[index] = { ...u[index], [field]: value }; return u; });
  const handleAddVariant = () =>
    setVariants((prev) => {
      const candidates = [
        { variant_type: "official_sample", size_ml: 1.7, price: 650, stock: 10, active: true },
        { variant_type: "travel_spray", size_ml: 10, price: 1499, stock: 15, active: true },
        { variant_type: "full_bottle", size_ml: 100, price: 9999, stock: 5, active: true },
        { variant_type: "sample", size_ml: 30, price: 2999, stock: 10, active: true },
        { variant_type: "sample", size_ml: 20, price: 2499, stock: 15, active: true },
      ];
      const exists = (c) =>
        prev.some(
          (v) =>
            normalizeVariantType(v.variant_type) === c.variant_type &&
            Number(v.size_ml) === Number(c.size_ml)
        );
      const next = candidates.find((c) => !exists(c)) || {
        variant_type: "sample",
        size_ml: "",
        price: "",
        stock: 10,
        active: true,
      };
      return [...prev, next];
    });
  const handleRemoveVariant = (index) => setVariants((prev) => prev.filter((_, idx) => idx !== index));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) { alert("Perfume name is required."); return; }

    // Validate unique (variant_type, size_ml) pairs and positive numbers before saving
    const seen = new Set();
    const cleanedVariants = [];
    for (const v of variants) {
      const variantType = normalizeVariantType(v.variant_type);
      const sizeMl = Number(v.size_ml);
      const price = Number(v.price);
      if (!Number.isFinite(sizeMl) || sizeMl <= 0 || !Number.isFinite(price) || price <= 0) {
        alert("Each variant must have a positive size (ml) and price (₹).");
        return;
      }
      const key = `${variantType}:${sizeMl.toFixed(2)}`;
      if (seen.has(key)) {
        alert(`Duplicate variant: ${formatVariantLabel(sizeMl, variantType)} appears more than once. Please use a different size or variant type.`);
        return;
      }
      seen.add(key);
      cleanedVariants.push({
        ...v,
        variant_type: variantType,
        size_ml: sizeMl,
        price,
        stock: Math.max(0, Math.floor(Number(v.stock ?? 0))),
        active: v.active !== false,
      });
    }

    setSaving(true);
    const cleanAccords = normalizeAccords(accords).filter((a) => a.name && a.name.trim());
    await onSave({
      ...formData,
      variants: cleanedVariants,
      topNotes: Array.isArray(topNotes) ? topNotes.filter(Boolean) : [],
      middleNotes: Array.isArray(middleNotes) ? middleNotes.filter(Boolean) : [],
      baseNotes: Array.isArray(baseNotes) ? baseNotes.filter(Boolean) : [],
      accords: cleanAccords,
      vibe,
      longevity,
      projection,
      whenToWear,
    });
    setSaving(false);
  };

  const totalNotes = topNotes.length + middleNotes.length + baseNotes.length;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 bg-black/85 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-3xl bg-[#171715] border border-white/15 p-6 lg:p-8 text-xs my-4 rounded-2xl">
        {/* Pinned Top-Right Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-5 right-5 text-[#8e8a82] hover:text-[#f4efe6] hover:bg-white/10 p-1.5 rounded-full transition cursor-pointer z-10"
          title="Close (Esc)"
        >
          <X size={18} />
        </button>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-white/10 mb-6 gap-3 pr-10">
          <div>
            <h2 className="font-display text-2xl text-[#f4efe6]">{product ? `Edit: ${product.name}` : "Add New Fragrance"}</h2>
            <p className="text-[11px] text-[#8e8a82] mt-0.5">Fill in basic details, then expand sections below to edit or add olfactory data.</p>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">
            <button
              type="button"
              onClick={handleToggleAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-[#c5c1b9] hover:text-[#f4efe6] bg-white/5 hover:bg-white/10 border border-white/15 rounded-xl transition cursor-pointer"
            >
              <span>{allExpanded ? "Collapse Sections" : "Expand All Sections"}</span>
            </button>
            <button
              type="button"
              onClick={handleAutoFillFromCatalog}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-[#c6a15b] hover:text-[#11110f] bg-[#c6a15b]/10 hover:bg-[#c6a15b] border border-[#c6a15b]/30 rounded-xl transition cursor-pointer"
              title="Auto-fill fragrance notes, accords, and performance from standard database"
            >
              <Droplets size={13} />
              <span>Auto-Fill Standard Notes</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">

          {/* ── SECTION A: Basic Info ── */}
          <CollapsibleSection
            title="A. Basic Information"
            subtitle="Name, Brand, Category, Gender, Type"
            isOpen={sectionsOpen.info}
            onToggle={() => toggleSection("info")}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block uppercase tracking-wider text-[11px] text-[#8e8a82] mb-1 font-medium">Fragrance Name *</label>
                <FragranceNameInput
                  value={formData.name}
                  onChange={(name) => setFormData((prev) => ({ ...prev, name }))}
                  onSelectCatalogPerfume={handleSelectCatalogPerfume}
                />
              </div>
              <div>
                <label className="block uppercase tracking-wider text-[11px] text-[#8e8a82] mb-1 font-medium">Fragrance Brand</label>
                <BrandAutocompleteInput
                  value={formData.brand}
                  onChange={(brand) => setFormData((prev) => ({ ...prev, brand }))}
                  existingBrands={existingBrands}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block uppercase tracking-wider text-[11px] text-[#8e8a82] font-medium">Category</label>
                  {isCustomCategory && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsCustomCategory(false);
                        setFormData((prev) => ({ ...prev, category: "Designer" }));
                      }}
                      className="text-[10px] text-[#c6a15b] hover:underline cursor-pointer"
                    >
                      ← Back to presets
                    </button>
                  )}
                </div>
                {!isCustomCategory ? (
                  <select
                    value={
                      CATEGORIES.some((c) => c.toLowerCase() === (formData.category || "").toLowerCase())
                        ? CATEGORIES.find((c) => c.toLowerCase() === (formData.category || "").toLowerCase())
                        : "__custom__"
                    }
                    onChange={(e) => {
                      if (e.target.value === "__custom__") {
                        setIsCustomCategory(true);
                      } else {
                        setFormData((prev) => ({ ...prev, category: e.target.value }));
                      }
                    }}
                    className="w-full rounded-xl bg-[#11110f] border border-white/15 px-3 py-2.5 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c} className="bg-[#171715]">{c}</option>
                    ))}
                    <option value="__custom__" className="bg-[#171715] text-[#c6a15b]">+ Custom Category...</option>
                  </select>
                ) : (
                  <input
                    type="text"
                    value={formData.category}
                    onChange={(e) => setFormData((prev) => ({ ...prev, category: e.target.value }))}
                    placeholder="e.g. Gourmand / Aquatic"
                    className="w-full rounded-xl bg-[#11110f] border border-white/15 px-3 py-2.5 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none"
                    autoFocus
                  />
                )}
              </div>
              <div>
                <label className="block uppercase tracking-wider text-[11px] text-[#8e8a82] mb-1.5 font-medium">Target Gender</label>
                <select value={formData.gender} onChange={(e) => setFormData({ ...formData, gender: e.target.value })} className="w-full rounded-xl bg-[#11110f] border border-white/15 px-3 py-2.5 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none">
                  {GENDERS.map((g) => <option key={g} value={g} className="bg-[#171715]">{g}</option>)}
                </select>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block uppercase tracking-wider text-[11px] text-[#8e8a82] font-medium">Concentration</label>
                  {isCustomType && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsCustomType(false);
                        setFormData((prev) => ({ ...prev, type: "EDP" }));
                      }}
                      className="text-[10px] text-[#c6a15b] hover:underline cursor-pointer"
                    >
                      ← Back to presets
                    </button>
                  )}
                </div>
                {!isCustomType ? (
                  <select
                    value={
                      CONCENTRATIONS.some((c) => c.toLowerCase() === (formData.type || "").trim().toLowerCase())
                        ? CONCENTRATIONS.find((c) => c.toLowerCase() === (formData.type || "").trim().toLowerCase())
                        : "__custom__"
                    }
                    onChange={(e) => {
                      if (e.target.value === "__custom__") {
                        setIsCustomType(true);
                      } else {
                        setFormData((prev) => ({ ...prev, type: e.target.value }));
                      }
                    }}
                    className="w-full rounded-xl bg-[#11110f] border border-white/15 px-3 py-2.5 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none"
                  >
                    {CONCENTRATIONS.map((c) => (
                      <option key={c} value={c} className="bg-[#171715]">{c}</option>
                    ))}
                    <option value="__custom__" className="bg-[#171715] text-[#c6a15b]">+ Custom Concentration...</option>
                  </select>
                ) : (
                  <input
                    type="text"
                    value={formData.type}
                    onChange={(e) => setFormData((prev) => ({ ...prev, type: e.target.value }))}
                    placeholder="e.g. Absolu / Cologne Intense"
                    className="w-full rounded-xl bg-[#11110f] border border-white/15 px-3 py-2.5 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none"
                    autoFocus
                  />
                )}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block uppercase tracking-wider text-[11px] text-[#8e8a82] mb-1.5 font-medium">Weather / Season</label>
                <input type="text" value={formData.weather} onChange={(e) => setFormData({ ...formData, weather: e.target.value })} placeholder="e.g. Winter / Summer" className="w-full rounded-xl bg-[#11110f] border border-white/15 px-3 py-2.5 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none" />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {SEASON_CHIPS.map((chip) => {
                    const active = isSeasonActive(formData.weather, chip);
                    return <button key={chip} type="button" onClick={() => setFormData((prev) => ({ ...prev, weather: toggleSeasonInString(prev.weather, chip) }))} className={`text-[10px] px-2.5 py-1 rounded-full border transition-colors cursor-pointer ${active ? "bg-[#c6a15b]/20 border-[#c6a15b] text-[#f4efe6] font-medium" : "bg-white/5 border-white/10 text-[#8e8a82] hover:border-white/20"}`}>{active ? `✓ ${chip}` : `+ ${chip}`}</button>;
                  })}
                </div>
              </div>
              <div>
                <label className="block uppercase tracking-wider text-[11px] text-[#8e8a82] mb-1.5 font-medium">Full Bottle Reference Price (₹)</label>
                <input type="number" value={formData.fullBottlePrice} onChange={(e) => setFormData({ ...formData, fullBottlePrice: e.target.value })} placeholder="e.g. 28000" className="w-full rounded-xl bg-[#11110f] border border-white/15 px-3 py-2.5 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none" />
                <p className="text-[10px] text-[#8e8a82] mt-1.5">Original retail price for savings comparison.</p>
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block uppercase tracking-wider text-[11px] text-[#8e8a82] font-medium">Bottle Image</label>
                <button type="button" onClick={() => fileInputRef.current?.click()} disabled={uploadingImage} className="inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-medium text-[#c6a15b] hover:text-[#11110f] bg-[#c6a15b]/10 hover:bg-[#c6a15b] border border-[#c6a15b]/30 rounded-xl transition cursor-pointer disabled:opacity-50">
                  {uploadingImage ? <><Loader2 size={12} className="animate-spin" /><span>Uploading...</span></> : <><Upload size={12} /><span>Browse File</span></>}
                </button>
              </div>
              <input type="file" ref={fileInputRef} onChange={handleFileSelect} accept="image/*" className="hidden" />
              <div className="flex items-center gap-3">
                {formData.imageUrl && <div className="w-11 h-11 shrink-0 border border-white/15 bg-black/40 overflow-hidden flex items-center justify-center rounded-xl"><img src={formData.imageUrl} alt="Preview" className="w-full h-full object-contain" onError={(e) => { e.currentTarget.style.display = "none"; }} /></div>}
                <div className="relative flex-1">
                  <input type="text" value={formData.imageUrl} onChange={(e) => setFormData({ ...formData, imageUrl: e.target.value })} placeholder="/images/perfumes/aventus.png or paste URL" className="w-full rounded-xl bg-[#11110f] border border-white/15 px-3 py-2.5 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none pr-8" />
                  {formData.imageUrl && <button type="button" onClick={() => setFormData({ ...formData, imageUrl: "" })} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8e8a82] hover:text-[#f4efe6] cursor-pointer"><X size={14} /></button>}
                </div>
              </div>
              {uploadError && <p className="text-[11px] text-[#d49a6a] mt-1">{uploadError}</p>}
            </div>
            <div>
              <label className="block uppercase tracking-wider text-[11px] text-[#8e8a82] mb-1 font-medium">Description / Scent Profile</label>
              <textarea rows={3} value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} placeholder="Describe the fragrance character, opening, heart, and dry-down..." className="w-full rounded-xl bg-[#11110f] border border-white/15 p-3 text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none" />
            </div>
          </CollapsibleSection>

          {/* ── SECTION B: Perfume Pyramid (Notes) ── */}
          <CollapsibleSection
            title="B. Perfume Pyramid — Notes"
            subtitle="Top, Heart & Base notes shown on product page"
            badge={totalNotes > 0 ? `${totalNotes} notes` : "not set"}
            isOpen={sectionsOpen.notes}
            onToggle={() => toggleSection("notes")}
            className="relative focus-within:z-30"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-1 border-b border-white/5">
              <p className="text-[11px] text-[#8e8a82]">
                Type note and press Enter or comma. Notes without images show 📷 — click to search or change photos.
              </p>
              <button
                type="button"
                onClick={handleAutoFillFromCatalog}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-[#c6a15b] hover:text-[#11110f] bg-[#c6a15b]/15 hover:bg-[#c6a15b] border border-[#c6a15b]/30 rounded-xl transition cursor-pointer self-start sm:self-auto shrink-0"
                title="Fill notes and accords automatically from standard perfume database"
              >
                <Droplets size={12} />
                <span>Auto-Fill Notes for "{formData.name || product?.name || 'Perfume'}"</span>
              </button>
            </div>

            {noteImageFinderSuccess && (
              <div className="p-3 rounded-xl bg-[#c6a15b]/10 border border-[#c6a15b]/35 text-[#d8c08a] text-xs flex items-center justify-between animate-in fade-in">
                <div className="flex items-center gap-2">
                  <Check size={14} className="text-[#c6a15b] shrink-0" />
                  <span>{noteImageFinderSuccess}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setNoteImageFinderSuccess("")}
                  className="text-[#c6a15b] hover:text-[#f4efe6] cursor-pointer"
                >
                  <X size={12} />
                </button>
              </div>
            )}

            <TagInput
              label="🔝 Top Notes — Opening (First 15–30 mins)"
              tags={topNotes}
              onChange={setTopNotes}
              placeholder="e.g. Bergamot, Lemon, Pink Pepper..."
              onSelectNoteForImage={handleSelectNoteForImageFinder}
              searchingNote={searchingNote}
            />
            <TagInput
              label="💛 Middle / Heart Notes — Core Body (Hours 2–5)"
              tags={middleNotes}
              onChange={setMiddleNotes}
              placeholder="e.g. Rose, Iris, Jasmine..."
              onSelectNoteForImage={handleSelectNoteForImageFinder}
              searchingNote={searchingNote}
            />
            <TagInput
              label="🌑 Base Notes — Dry Down (Hours 5+)"
              tags={baseNotes}
              onChange={setBaseNotes}
              placeholder="e.g. Vanilla, Cedarwood, Amber, Musk..."
              onSelectNoteForImage={handleSelectNoteForImageFinder}
              searchingNote={searchingNote}
            />
          </CollapsibleSection>

          {/* ── SECTION C: Main Accords ── */}
          <CollapsibleSection
            title="C. Main Accords & Themes"
            subtitle="Coloured bars shown under the fragrance name"
            badge={accords.length > 0 ? `${accords.length} active` : "0 set"}
            isOpen={sectionsOpen.accords}
            onToggle={() => toggleSection("accords")}
          >
            <p className="text-[11px] text-[#8e8a82] -mt-1">
              Click any quick-add tag below to toggle it on/off, or click "Add Custom Accord". Drag slider to adjust bar width.
            </p>

            {/* Quick Add Preset Accords */}
            <div className="p-3.5 bg-white/5 rounded-2xl border border-white/10 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-[#8e8a82] font-semibold uppercase tracking-wider">
                    Quick Add / Toggle Accords:
                  </span>
                  <span className="text-[10px] bg-[#c6a15b]/20 text-[#c6a15b] px-2 py-0.5 rounded-full font-mono font-medium">
                    {accords.length} selected
                  </span>
                </div>

                {/* Search accords filter */}
                <div className="relative w-full sm:w-56">
                  <input
                    type="text"
                    value={accordSearch}
                    onChange={(e) => setAccordSearch(e.target.value)}
                    placeholder="Filter accords (e.g. tobacco, fresh)..."
                    className="w-full rounded-xl bg-[#11110f] border border-white/15 px-2.5 py-1 text-[11px] text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none pr-6"
                  />
                  {accordSearch && (
                    <button
                      type="button"
                      onClick={() => setAccordSearch("")}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[#8e8a82] hover:text-[#f4efe6] cursor-pointer"
                    >
                      <X size={11} />
                    </button>
                  )}
                </div>
              </div>

              {/* Category Filter Chips */}
              <div className="flex flex-wrap items-center gap-1.5 pb-2 border-b border-white/10">
                {ACCORD_CATEGORIES.map((cat) => {
                  const isActive = accordCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setAccordCategory(cat.id);
                        setAccordSearch("");
                      }}
                      className={`text-[10px] px-2.5 py-1 rounded-xl transition cursor-pointer font-medium ${isActive
                          ? "bg-[#c6a15b] text-[#11110f] font-semibold shadow-sm"
                          : "bg-white/5 hover:bg-white/10 text-[#8e8a82] hover:text-[#f4efe6]"
                        }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              {/* Accord chips */}
              <div className="flex flex-wrap items-center gap-1.5 max-h-48 overflow-y-auto pr-1">
                {filteredPresetAccords.length > 0 ? (
                  filteredPresetAccords.map((acc) => {
                    const isSelected = accords.some(
                      (a) => (typeof a === "string" ? a : a?.name || "").trim().toLowerCase() === acc.name.toLowerCase()
                    );
                    return (
                      <button
                        key={acc.name}
                        type="button"
                        onClick={() => {
                          if (isSelected) {
                            // Toggle OFF (remove from list)
                            setAccords((prev) =>
                              prev.filter(
                                (a) => (typeof a === "string" ? a : a?.name || "").trim().toLowerCase() !== acc.name.toLowerCase()
                              )
                            );
                          } else {
                            // Toggle ON (add to list)
                            setAccords((prev) => [
                              ...prev,
                              { name: acc.name, percentage: acc.pct, color: acc.color },
                            ]);
                          }
                        }}
                        className={`text-[11px] px-2.5 py-1 rounded-xl transition cursor-pointer flex items-center gap-1.5 border font-medium ${isSelected
                            ? "bg-[#c6a15b] text-[#11110f] border-[#c6a15b] shadow-sm font-semibold"
                            : "bg-[#171715] hover:bg-[#c6a15b]/20 text-[#c5c1b9] hover:text-[#c6a15b] border-white/10 hover:border-[#c6a15b]/40"
                          }`}
                        title={isSelected ? `Click to remove ${acc.name}` : `Click to add ${acc.name}`}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0 border border-black/30"
                          style={{ backgroundColor: acc.color }}
                        />
                        <span className="font-bold">{isSelected ? "✓" : "+"}</span>
                        <span>{acc.name}</span>
                      </button>
                    );
                  })
                ) : (
                  <div className="text-[11px] text-[#8e8a82] italic py-2">
                    No accords matching "{accordSearch}". You can click "Add Custom Accord" below.
                  </div>
                )}
              </div>
            </div>

            {/* Live Bar Chart Preview (Auto-arranged Highest % on Top) */}
            {accords.length > 0 && (
              <div className="p-3 bg-black/40 rounded-2xl border border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-[#c6a15b] font-semibold uppercase tracking-wider flex items-center gap-1.5">
                    <span>📊 Live Bar Chart Preview (highest display weight first)</span>
                  </span>
                </div>
                <div className="space-y-1.5 max-w-lg">
                  {prepareAccordBars(accords, { minWidth: 24 }).map((a, idx) => {
                    const isLightText = a.textColor === "#f7f5f0";
                    return (
                      <div
                        key={`${a.name}-${idx}`}
                        className="h-6 rounded-lg flex items-center justify-between px-2.5 border border-white/5 shadow-sm transition-all duration-300"
                        style={{
                          backgroundColor: a.color,
                          width: `${a.widthPercent}%`,
                        }}
                      >
                        <span
                          className={`text-[11px] font-medium capitalize truncate ${
                            isLightText ? "drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]" : ""
                          }`}
                          style={{ color: a.textColor }}
                        >
                          {a.name}
                        </span>
                        <span
                          className={`text-[10px] font-mono font-bold ml-2 shrink-0 ${
                            isLightText ? "drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]" : ""
                          }`}
                          style={{ color: a.textColor }}
                        >
                          {a.weight ?? 50} wt
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Accord Rows */}
            <div className="space-y-2">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-[10px] text-[#8e8a82] font-semibold uppercase tracking-wider">
                  Accord Sliders:
                </span>
              </div>
              {accords.map((accord, i) => (
                <AccordRow
                  key={i}
                  accord={accord}
                  index={i}
                  onChange={handleAccordChange}
                  onRemove={handleRemoveAccord}
                />
              ))}
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={handleAddAccord}
                className="inline-flex items-center gap-1.5 text-[11px] text-[#c6a15b] hover:text-[#e4cf9b] hover:underline font-semibold cursor-pointer"
              >
                <Plus size={13} /> Add Custom Accord
              </button>
              {accords.length > 0 && (
                <button
                  type="button"
                  onClick={() => setAccords([])}
                  className="text-[10px] text-[#8e8a82] hover:text-[#d8c08a] underline cursor-pointer"
                >
                  Clear all accords
                </button>
              )}
            </div>

            {accords.length === 0 && (
              <p className="text-[11px] text-[#8e8a82] italic">
                No accords added yet — click any tag above or "Add Custom Accord".
              </p>
            )}
          </CollapsibleSection>

          {/* ── SECTION D: Performance & Character ── */}
          <CollapsibleSection
            title="D. Performance & Character"
            subtitle="Longevity, Projection & Vibe shown in product specs"
            badge={(longevity || projection || vibe) ? "set" : "not set"}
            isOpen={sectionsOpen.performance}
            onToggle={() => toggleSection("performance")}
          >
            <div>
              <label className="block uppercase tracking-wider text-[11px] text-[#8e8a82] mb-1.5 font-medium">Scent Vibe / Character</label>
              <input type="text" value={vibe} onChange={(e) => setVibe(e.target.value)} placeholder="e.g. Aged Pipe Tobacco, Warm Spices & Rich Resins" className="w-full rounded-xl bg-[#11110f] border border-white/15 px-3 py-2.5 text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none" />
              <p className="text-[10px] text-[#8e8a82] mt-1">Short evocative phrase shown next to the Perfume Pyramid header.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block uppercase tracking-wider text-[11px] text-[#8e8a82] mb-1.5 font-medium">Longevity</label>
                <select value={longevity} onChange={(e) => setLongevity(e.target.value)} className="w-full rounded-xl bg-[#11110f] border border-white/15 px-3 py-2.5 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none">
                  <option value="" className="bg-[#171715] text-[#8e8a82]">— Select longevity —</option>
                  {LONGEVITY_OPTIONS.map((l) => <option key={l} value={l} className="bg-[#171715]">{l}</option>)}
                </select>
              </div>
              <div>
                <label className="block uppercase tracking-wider text-[11px] text-[#8e8a82] mb-1.5 font-medium">Projection / Sillage</label>
                <select value={projection} onChange={(e) => setProjection(e.target.value)} className="w-full rounded-xl bg-[#11110f] border border-white/15 px-3 py-2.5 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none">
                  <option value="" className="bg-[#171715] text-[#8e8a82]">— Select projection —</option>
                  {PROJECTION_OPTIONS.map((p) => <option key={p} value={p} className="bg-[#171715]">{p}</option>)}
                </select>
              </div>
            </div>
          </CollapsibleSection>

          {/* ── SECTION E: When to Wear ── */}
          <CollapsibleSection
            title="E. When to Wear — Season & Time Ratings"
            subtitle="Displayed as the season suitability chart"
            isOpen={sectionsOpen.whenToWear}
            onToggle={() => toggleSection("whenToWear")}
          >
            <p className="text-[11px] text-[#8e8a82] -mt-1">Drag each slider to set suitability. Higher % = more recommended.</p>
            <WhenToWearSliders values={whenToWear} onChange={setWhenToWear} />
          </CollapsibleSection>

          {/* ── SECTION F: Decant Sizes & Pricing ── */}
          <CollapsibleSection
            title="F. Decant Sizes & Pricing (₹)"
            subtitle="Official samples, decants, travel sprays, and full bottles"
            badge={`${variants.length} variant${variants.length !== 1 ? "s" : ""}`}
            isOpen={sectionsOpen.variants}
            onToggle={() => toggleSection("variants")}
          >
            <div className="space-y-2">
              {variants.map((v, idx) => (
                <div key={idx} className="flex flex-wrap items-center gap-3 bg-[#171715] p-2.5 border border-white/5 rounded-xl">
                  <div className="w-36 sm:w-40">
                    <label className="block text-[10px] text-[#8e8a82]">Variant Type</label>
                    <select
                      value={normalizeVariantType(v.variant_type)}
                      onChange={(e) => handleVariantChange(idx, "variant_type", e.target.value)}
                      className="w-full rounded-lg bg-[#11110f] border border-white/15 px-2.5 py-1.5 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none cursor-pointer"
                    >
                      {VARIANT_TYPES.map((vt) => (
                        <option key={vt.value} value={vt.value}>
                          {vt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="w-20">
                    <label className="block text-[10px] text-[#8e8a82]">Size (ml)</label>
                    <input type="number" step="any" min="0.1" required value={v.size_ml} onChange={(e) => handleVariantChange(idx, "size_ml", e.target.value)} className="w-full rounded-lg bg-[#11110f] border border-white/15 px-2.5 py-1.5 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none" />
                  </div>
                  <div className="w-24">
                    <label className="block text-[10px] text-[#8e8a82]">Price (₹)</label>
                    <input type="number" min="1" required value={v.price} onChange={(e) => handleVariantChange(idx, "price", e.target.value)} className="w-full rounded-lg bg-[#11110f] border border-white/15 px-2.5 py-1.5 text-xs text-[#c6a15b] font-semibold focus:border-[#c6a15b] focus:outline-none" />
                  </div>
                  <div className="w-20">
                    <label className="block text-[10px] text-[#8e8a82]">Stock</label>
                    <input type="number" min="0" value={v.stock ?? 0} onChange={(e) => handleVariantChange(idx, "stock", e.target.value)} className="w-full rounded-lg bg-[#11110f] border border-white/15 px-2.5 py-1.5 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none" />
                  </div>
                  <div className="flex items-center gap-1.5 mt-3">
                    <input type="checkbox" id={`active-${idx}`} checked={v.active !== false} onChange={(e) => handleVariantChange(idx, "active", e.target.checked)} className="accent-[#c6a15b] cursor-pointer" />
                    <label htmlFor={`active-${idx}`} className="text-[11px] text-[#8e8a82] cursor-pointer">Active</label>
                  </div>
                  <button type="button" onClick={() => handleRemoveVariant(idx)} title="Delete variant" className="ml-auto text-[#8e8a82] hover:text-red-400 p-1 cursor-pointer"><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
            <button type="button" onClick={handleAddVariant} className="inline-flex items-center gap-1 text-[11px] uppercase tracking-wider text-[#c6a15b] hover:underline font-semibold cursor-pointer mt-1"><Plus size={12} /> Add Size Variant</button>
          </CollapsibleSection>

          {/* Placeholder Review Status */}
          {product && (
            <label className="flex items-center gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(formData.isPlaceholder)}
                onChange={(e) => setFormData((prev) => ({ ...prev, isPlaceholder: e.target.checked }))}
                className="accent-amber-400 cursor-pointer"
              />
              <span>
                <strong>Placeholder / Needs Review</strong> — uncheck once you have replaced temporary descriptions, notes, prices, and bottle image.
              </span>
            </label>
          )}

          {/* Form Actions */}
          <div className="flex justify-end gap-3 pt-3 border-t border-white/10">
            <button type="button" onClick={onClose} className="rounded-xl border border-white/15 px-5 py-2.5 uppercase tracking-wider text-xs text-[#c5c1b9] hover:bg-white/5 transition cursor-pointer">Cancel</button>
            <button type="submit" disabled={saving} className="rounded-xl border border-[#c6a15b] bg-[#c6a15b] px-6 py-2.5 uppercase tracking-wider text-xs font-semibold text-[#11110f] hover:bg-[#d8c08a] transition disabled:opacity-50 cursor-pointer">{saving ? "Saving..." : product ? "Update Fragrance" : "Publish Fragrance"}</button>
          </div>
        </form>

        {activeNoteForFinder && (
          <NoteImageFinder
            noteName={activeNoteForFinder}
            token={token}
            onClose={() => {
              setActiveNoteForFinder(null);
              setSearchingNote(null);
            }}
            onImageSaved={handleNoteImageSaved}
          />
        )}
      </div>
    </div>
  );
}
