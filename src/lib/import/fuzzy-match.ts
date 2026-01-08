/**
 * Fuzzy String Matching Utilities
 *
 * Implements Levenshtein distance and string similarity scoring
 * for matching imported names to existing members.
 */

/**
 * Calculate Levenshtein distance between two strings
 * Returns the minimum number of single-character edits needed to transform s1 into s2
 */
export function levenshteinDistance(s1: string, s2: string): number {
  const len1 = s1.length;
  const len2 = s2.length;

  // Create distance matrix
  const matrix: number[][] = [];

  // Initialize first column
  for (let i = 0; i <= len1; i++) {
    matrix[i] = [i];
  }

  // Initialize first row
  for (let j = 0; j <= len2; j++) {
    matrix[0][j] = j;
  }

  // Fill in the rest of the matrix
  for (let i = 1; i <= len1; i++) {
    for (let j = 1; j <= len2; j++) {
      const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1, // deletion
        matrix[i][j - 1] + 1, // insertion
        matrix[i - 1][j - 1] + cost // substitution
      );
    }
  }

  return matrix[len1][len2];
}

/**
 * Calculate similarity score between two strings (0-100)
 * Higher score = more similar
 */
export function stringSimilarity(s1: string, s2: string): number {
  if (s1 === s2) return 100;
  if (!s1 || !s2) return 0;

  const maxLen = Math.max(s1.length, s2.length);
  if (maxLen === 0) return 100;

  const distance = levenshteinDistance(s1, s2);
  const similarity = ((maxLen - distance) / maxLen) * 100;

  return Math.round(similarity);
}

/**
 * Normalize a name for matching
 * - Lowercase
 * - Remove extra whitespace
 * - Remove common suffixes/prefixes
 * - Trim
 */
export function normalizeName(name: string): string {
  if (!name) return "";

  return name
    .toLowerCase()
    .replace(/\s+/g, " ") // Normalize whitespace
    .replace(/[^\w\s'-]/g, "") // Remove special chars except hyphen/apostrophe
    .replace(/\b(mr|mrs|ms|dr|jr|sr|ii|iii|iv)\b\.?/gi, "") // Remove titles
    .trim();
}

/**
 * Split a full name into parts for comparison
 */
export function splitName(fullName: string): { first: string; last: string; middle?: string } {
  const parts = normalizeName(fullName).split(" ").filter(Boolean);

  if (parts.length === 0) {
    return { first: "", last: "" };
  }

  if (parts.length === 1) {
    return { first: parts[0], last: "" };
  }

  if (parts.length === 2) {
    return { first: parts[0], last: parts[1] };
  }

  // 3+ parts: first is first, last is last, middle is everything else
  return {
    first: parts[0],
    last: parts[parts.length - 1],
    middle: parts.slice(1, -1).join(" "),
  };
}

/**
 * Calculate name match score considering first/last name separately
 */
export function nameMatchScore(name1: string, name2: string): number {
  const norm1 = normalizeName(name1);
  const norm2 = normalizeName(name2);

  // Exact match after normalization
  if (norm1 === norm2) return 100;

  // Split into parts
  const parts1 = splitName(name1);
  const parts2 = splitName(name2);

  // Score first and last names separately
  const firstScore = stringSimilarity(parts1.first, parts2.first);
  const lastScore = stringSimilarity(parts1.last, parts2.last);

  // Weight last name more heavily (60/40 split)
  const weightedScore = lastScore * 0.6 + firstScore * 0.4;

  // Also check full string similarity as a floor
  const fullScore = stringSimilarity(norm1, norm2);

  // Return the higher of the two scores
  return Math.round(Math.max(weightedScore, fullScore));
}

/**
 * Find best matches for a name from a list of candidates
 */
export interface MatchCandidate {
  id: string;
  name: string;
  firstName?: string;
  lastName?: string;
}

export interface MatchResult {
  candidate: MatchCandidate;
  score: number;
  matchType: "exact" | "fuzzy";
}

export function findBestMatches(
  inputName: string,
  candidates: MatchCandidate[],
  options: {
    maxResults?: number;
    minScore?: number;
    exactThreshold?: number;
  } = {}
): MatchResult[] {
  const { maxResults = 5, minScore = 50, exactThreshold = 95 } = options;

  const normalizedInput = normalizeName(inputName);

  const results: MatchResult[] = [];

  for (const candidate of candidates) {
    // Build candidate full name
    const candidateName =
      candidate.name ||
      `${candidate.firstName || ""} ${candidate.lastName || ""}`.trim();

    const normalizedCandidate = normalizeName(candidateName);

    // Check for exact match
    if (normalizedInput === normalizedCandidate) {
      results.push({
        candidate,
        score: 100,
        matchType: "exact",
      });
      continue;
    }

    // Calculate fuzzy score
    const score = nameMatchScore(inputName, candidateName);

    if (score >= minScore) {
      results.push({
        candidate,
        score,
        matchType: score >= exactThreshold ? "exact" : "fuzzy",
      });
    }
  }

  // Sort by score descending and limit results
  return results.sort((a, b) => b.score - a.score).slice(0, maxResults);
}

/**
 * Check if a name is likely the same person with common variations
 */
export function isLikelyMatch(name1: string, name2: string): boolean {
  const score = nameMatchScore(name1, name2);
  return score >= 85;
}

/**
 * Generate possible name variations for matching
 */
export function generateNameVariations(name: string): string[] {
  const parts = splitName(name);
  const variations: Set<string> = new Set();

  // Original normalized
  variations.add(normalizeName(name));

  // First Last
  if (parts.first && parts.last) {
    variations.add(`${parts.first} ${parts.last}`);
    variations.add(`${parts.last} ${parts.first}`); // Reversed
  }

  // With middle initial
  if (parts.middle) {
    const initial = parts.middle[0];
    variations.add(`${parts.first} ${initial} ${parts.last}`);
    variations.add(`${parts.first} ${initial}. ${parts.last}`);
  }

  // First name only (for single-name matches)
  if (parts.first) {
    variations.add(parts.first);
  }

  return Array.from(variations);
}
