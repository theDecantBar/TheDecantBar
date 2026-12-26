/**
 * Typo-tolerant fragrance search utility.
 * Supports exact/prefix/substring ranking, Damerau-Levenshtein typo matching,
 * repeated-letter collapsing ("hawass" -> "hawas"), and starting-letter fallback.
 */

export function normalizeSearchText(input) {
  return String(input || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function squashRepeats(str) {
  return str.replace(/(.)\1+/g, "$1");
}

function damerauLevenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  if (a === b) return 0;

  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + cost);
      }
      dp[i][j] = val;
    }
  }
  return dp[m][n];
}

function maxEditsForLength(len) {
  if (len <= 2) return 0;
  if (len <= 5) return 1;
  return 2;
}

function scoreTokenAgainstWord(qWord, tWord) {
  if (!qWord || !tWord) return 0;
  if (tWord === qWord) return 130;
  if (tWord.startsWith(qWord)) return 105;

  const qSquash = squashRepeats(qWord);
  const tSquash = squashRepeats(tWord);
  if (qSquash === tSquash) return 96;
  if (tSquash.startsWith(qSquash) && qSquash.length >= 2) return 85;
  if (qWord.length >= 3 && tWord.includes(qWord)) return 80;

  const maxEdits = maxEditsForLength(qWord.length);
  if (maxEdits === 0) return 0;

  // Guard length difference before full distance check
  if (Math.abs(qWord.length - tWord.length) <= maxEdits) {
    const dist = damerauLevenshtein(qWord, tWord);
    if (dist <= maxEdits) {
      const sameFirst = qWord[0] === tWord[0] ? 16 : 0;
      const sameTwo = qWord.length >= 2 && tWord.length >= 2 && qWord.slice(0, 2) === tWord.slice(0, 2) ? 10 : 0;
      return (dist === 1 ? 68 : 46) + sameFirst + sameTwo;
    }
  }

  // Squashed typo check ("haaawaas" vs "hawas")
  if (Math.abs(qSquash.length - tSquash.length) <= maxEdits && qSquash.length >= 3) {
    const sDist = damerauLevenshtein(qSquash, tSquash);
    if (sDist <= maxEdits) {
      const sameFirst = qSquash[0] === tSquash[0] ? 12 : 0;
      return (sDist === 1 ? 62 : 42) + sameFirst;
    }
  }

  // Prefix-window typo check for partial misspelled words ("sauvag" / "hawais" against longer words)
  if (qWord.length >= 4 && tWord.length > qWord.length) {
    const slice = tWord.slice(0, qWord.length);
    const pDist = damerauLevenshtein(qWord, slice);
    if (pDist <= 1) {
      return qWord[0] === tWord[0] ? 54 : 38;
    }
  }

  return 0;
}

function scoreProduct(product, qNorm, qWords) {
  const nameNorm = normalizeSearchText(product?.name);
  const brandNorm = normalizeSearchText(product?.brand);
  const categoryNorm = normalizeSearchText(product?.category);
  const weatherNorm = normalizeSearchText(product?.weather);
  const combinedTitle = `${brandNorm} ${nameNorm}`.trim();
  const fullText = `${combinedTitle} ${categoryNorm} ${weatherNorm}`.trim();

  if (!fullText) return 0;

  let baseScore = 0;
  if (nameNorm === qNorm) baseScore = 1000;
  else if (nameNorm.startsWith(qNorm)) baseScore = 650;
  else if (brandNorm.startsWith(qNorm)) baseScore = 550;
  else if (combinedTitle.startsWith(qNorm)) baseScore = 500;
  else if (nameNorm.includes(qNorm) || brandNorm.includes(qNorm)) baseScore = 380;

  const titleWords = combinedTitle.split(" ").filter(Boolean);
  const extraWords = `${categoryNorm} ${weatherNorm}`.split(" ").filter(Boolean);

  let tokenSum = 0;
  let matchedCount = 0;

  for (const qw of qWords) {
    let best = 0;
    for (const tw of titleWords) {
      const s = scoreTokenAgainstWord(qw, tw);
      if (s > best) best = s;
    }
    for (const ew of extraWords) {
      const s = Math.round(scoreTokenAgainstWord(qw, ew) * 0.75);
      if (s > best) best = s;
    }

    if (best > 0) {
      matchedCount++;
      tokenSum += best;
    }
  }

  // Require all tokens to match when <= 2 words; allow >= 60% tokens matched on 3+ words
  const minRequired = qWords.length <= 2 ? qWords.length : Math.ceil(qWords.length * 0.6);
  if (matchedCount < minRequired && baseScore === 0) {
    return 0;
  }

  return baseScore + tokenSum + matchedCount * 20;
}

function scoreStartingLetterFallback(product, qWords) {
  const firstWord = qWords[0] || "";
  if (!firstWord) return 0;

  const lead1 = firstWord[0];
  const lead2 = firstWord.length >= 2 ? firstWord.slice(0, 2) : null;

  const nameNorm = normalizeSearchText(product?.name);
  const brandNorm = normalizeSearchText(product?.brand);
  const words = `${brandNorm} ${nameNorm}`.split(" ").filter(Boolean);

  if (lead2 && (nameNorm.startsWith(lead2) || brandNorm.startsWith(lead2))) {
    return 40;
  }
  if (lead2 && words.some((w) => w.startsWith(lead2))) {
    return 32;
  }
  if (nameNorm.startsWith(lead1) || brandNorm.startsWith(lead1)) {
    return 20;
  }
  if (words.some((w) => w.startsWith(lead1))) {
    return 12;
  }
  return 0;
}

/**
 * Ranks products by exact/prefix/fuzzy relevance, falling back to products
 * starting with the same leading letters if typos yield no close matches.
 */
export function rankProductsBySearch(products, rawQuery, limit = 0) {
  if (!Array.isArray(products)) return [];
  const qNorm = normalizeSearchText(rawQuery);
  if (!qNorm) return limit > 0 ? products.slice(0, limit) : products;

  const qWords = qNorm.split(" ").filter(Boolean);
  const scored = [];

  for (const product of products) {
    const score = scoreProduct(product, qNorm, qWords);
    if (score > 0) {
      scored.push({ product, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return String(a.product?.name || "").localeCompare(String(b.product?.name || ""));
  });

  if (scored.length > 0) {
    const out = scored.map((item) => item.product);
    return limit > 0 ? out.slice(0, limit) : out;
  }

  // Fallback: show perfumes starting with matching leading characters ("h...", "ha...")
  const fallback = [];
  for (const product of products) {
    const fScore = scoreStartingLetterFallback(product, qWords);
    if (fScore > 0) {
      fallback.push({ product, score: fScore });
    }
  }

  fallback.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return String(a.product?.name || "").localeCompare(String(b.product?.name || ""));
  });

  const out = fallback.map((item) => item.product);
  return limit > 0 ? out.slice(0, limit) : out;
}
