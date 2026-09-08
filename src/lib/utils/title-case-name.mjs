const KEEP_UPPER = new Set(["CA", "CS", "LVH", "LT", "VP", "ST", "BNI", "IT", "HR"]);
const DR_VARIANTS = new Set(["DR", "DR.", "Dr", "Dr.", "dr", "dr.", "DR,", "Dr,", "dr,"]);

// Pre-pass A: split "PREFIX.NAME" or "PREFIX,NAME" at the punctuation, regardless of case.
// e.g. "DR.BINNY" → "DR. BINNY", "CA.Saharsh" → "CA. Saharsh", "Dr,Nitinkumar" → "Dr. Nitinkumar".
// The punctuation is an unambiguous structural marker — no lookahead ambiguity.
const TITLE_DOT_GLUE_RE = /\b(Dr|DR|dr|CA|CS|LVH|LT|VP|ST|BNI|IT|HR)[\.,]([A-Za-z])/g;

// Pre-pass B: split "PREFIXName" (no dot, no space) where the name starts with
// cap+lower — the signature of a proper name ("CSJaymeen" → "CS Jaymeen").
// (?=[A-Z][a-z]) is safe against all-caps words: "DREAM" has lookahead "EA"
// (A is uppercase), "DRAMA" has "AM" (M uppercase) — both fail. "CSJaymeen"
// has lookahead "Ja" (a is lowercase) — passes correctly.
const TITLE_NOSPACE_GLUE_RE = /\b(Dr\.?|DR\.?|dr\.?|CA\.?|CS\.?|LVH\.?|LT\.?|VP\.?|ST\.?|BNI\.?|IT\.?|HR\.?)(?=[A-Z][a-z])/g;

/**
 * Normalize a name for display:
 *   - collapses whitespace
 *   - inserts a space after a title prefix when the author omitted it ("Dr.Binny" → "Dr. Binny")
 *   - maps any Dr/DR/dr (with or without dot or comma) to "Dr." (capital D, dot)
 *   - keeps CA/CS/LVH/LT/VP/ST/BNI/IT/HR ALL-CAPS (no trailing dot even if user typed one)
 *   - title-cases every other word (first letter upper, rest lower)
 *   - preserves author spelling — "Virral", "Dhrumell" are left alone
 *
 * @param {string} text
 * @returns {string}
 */
export function titleCaseName(text) {
  if (!text) return text;
  // Step 1a: split "PREFIX.NAME" at the dot/comma (handles "DR.BINNY", "CA.Saharsh", "Dr,Nitinkumar").
  const dotSplit = text.trim().replace(TITLE_DOT_GLUE_RE, (_, pfx, letter) => `${pfx}. ${letter}`);
  // Step 1b: split "PREFIXName" where name starts cap+lower (handles "CSJaymeen").
  //          Safe against all-caps: "DREAM" lookahead "EA" (A≠lower) → no match.
  const fullySplit = dotSplit.replace(TITLE_NOSPACE_GLUE_RE, (_, pfx) => `${pfx} `);
  // Step 2: collapse whitespace.
  const collapsed = fullySplit.replace(/\s+/g, " ");
  // Step 3: title-case each whitespace-separated word. All prefix+name tokens are
  // already space-separated, so each word is individually normalised.
  return collapsed
    .split(" ")
    .map((w) => {
      if (!w) return w;
      if (DR_VARIANTS.has(w)) return "Dr.";
      const stripped = w.replace(/[\.,]+$/, "");
      const upper = stripped.toUpperCase();
      if (upper === "DR") return "Dr.";
      if (KEEP_UPPER.has(upper)) return upper;
      if (w.length === 1) return w.toUpperCase();
      return stripped.charAt(0).toUpperCase() + stripped.slice(1).toLowerCase();
    })
    .join(" ");
}
