/**
 * Pick the best subtitle for "what this person sells". Cascade:
 *   1. presentingCategory (a.k.a. Display Category) — author-entered, wins.
 *   2. last ">"-separated segment of bniCategory — BNI taxonomy's leaf.
 *   3. member.category — the Member table's free-form value from BNI import.
 *   4. empty string if all are blank.
 *
 * Example: "Retail > Diamonds > Diamonds" -> "Diamonds".
 * Handles trailing separators and whitespace-only segments.
 *
 * @param {{ presentingCategory: string | null | undefined, bniCategory: string | null | undefined, memberCategory: string | null | undefined }} opts
 * @returns {string}
 */
export function resolveCategorySubtitle(opts) {
  const presenting = (opts.presentingCategory ?? "").trim();
  if (presenting.length > 0) return presenting;

  const bni = (opts.bniCategory ?? "").trim();
  if (bni.length > 0) {
    const segments = bni.split(">").map((s) => s.trim()).filter((s) => s.length > 0);
    if (segments.length > 0) return segments[segments.length - 1];
  }

  return (opts.memberCategory ?? "").trim();
}

/**
 * Leaf of a BNI taxonomy path: the last non-empty ">"-separated segment
 * ("Health & Wellness > Doctor/Physician > Doctor/Physician" ->
 * "Doctor/Physician"). Values without a separator are only trimmed; blank or
 * missing values give "".
 *
 * @param {string | null | undefined} value
 * @returns {string}
 */
export function categoryLeaf(value) {
  const text = (value ?? "").trim();
  if (text.length === 0) return "";
  const segments = text.split(">").map((s) => s.trim()).filter((s) => s.length > 0);
  return segments.length > 0 ? segments[segments.length - 1] : "";
}
