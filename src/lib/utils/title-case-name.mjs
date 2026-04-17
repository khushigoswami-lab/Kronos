const KEEP_UPPER = new Set(["CA", "CS", "LVH", "LT", "VP", "ST", "BNI", "IT", "HR"]);
const DR_VARIANTS = new Set(["DR", "DR.", "Dr", "Dr.", "dr", "dr."]);

// Build a regex fragment that matches any title prefix (with optional dot)
// followed directly (no whitespace) by a letter. Used to insert the missing space.
const TITLE_GLUE_RE = /\b(Dr\.?|DR\.?|dr\.?|CA\.?|CS\.?|LVH\.?|LT\.?|VP\.?|ST\.?|BNI\.?|IT\.?|HR\.?)([A-Za-z])/g;

function insertSpaceAfterTitle(raw) {
  return raw.replace(TITLE_GLUE_RE, (_, title, nextLetter) => `${title} ${nextLetter}`);
}

/**
 * Normalize a name for display:
 *   - collapses whitespace
 *   - inserts a space after a title prefix when the author omitted it ("Dr.Binny" → "Dr. Binny")
 *   - maps any Dr/DR/dr (with or without dot) to "Dr." (capital D, dot)
 *   - keeps CA/CS/LVH/LT/VP/ST/BNI/IT/HR ALL-CAPS (no trailing dot even if user typed one)
 *   - title-cases every other word (first letter upper, rest lower)
 *   - preserves author spelling — "Virral", "Dhrumell" are left alone
 *
 * @param {string} text
 * @returns {string}
 */
export function titleCaseName(text) {
  if (!text) return text;
  const spaced = insertSpaceAfterTitle(text.trim()).replace(/\s+/g, " ");
  return spaced
    .split(" ")
    .map((w) => {
      if (!w) return w;
      if (DR_VARIANTS.has(w)) return "Dr.";
      const stripped = w.replace(/\.$/, "");
      const upper = stripped.toUpperCase();
      if (KEEP_UPPER.has(upper)) return upper;
      if (w.length === 1) return w.toUpperCase();
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    })
    .join(" ");
}
