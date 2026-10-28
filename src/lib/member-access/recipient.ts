/**
 * SEC-1: the ONE decision about whether a stored member email may receive mail
 * (verification codes or anything else). Pure: no Prisma, no environment, no
 * transport, no network. A usable-looking address proves neither ownership nor
 * delivery; this only removes known-unusable destinations.
 *
 * Exports exactly two functions. Do not add a second syntax check anywhere else.
 */

/** The only syntax check: one "@", no whitespace, no list delimiters ("," or ";"), a dot in the domain part. */
const MAILBOX_SYNTAX = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

function normalizeMailbox(email: string): string {
  return email.trim().toLowerCase();
}

/** Reserved / RFC test destinations, moved unchanged from email.ts isDummyEmail (ac3ac9f5 lines 20-23). */
function isReservedTestDestination(normalized: string): boolean {
  return (
    /@(.*\.)?(example\.(com|org|net)|test\.(com|org|net)|localhost)$/i.test(normalized) ||
    /\.(test|example|invalid|localhost)$/i.test(normalized) ||
    normalized.includes("@example.") ||
    normalized.endsWith("@test.com")
  );
}

export function isUnusableMemberEmail(email: unknown): boolean {
  if (typeof email !== "string") return true; // non-string
  const normalized = normalizeMailbox(email);
  if (normalized.length === 0) return true; // blank or whitespace-only
  if (normalized === "placeholder") return true; // literal PLACEHOLDER, any case
  if (normalized.startsWith("pending-")) return true; // pending imports
  if (!MAILBOX_SYNTAX.test(normalized)) return true; // malformed
  const domain = normalized.slice(normalized.lastIndexOf("@") + 1);
  if (domain === "bni" || domain.endsWith(".bni")) return true; // fabricated <first>.<last>@kronos.bni
  if (domain === "seating.placeholder" || domain.endsWith(".seating.placeholder")) return true;
  return isReservedTestDestination(normalized);
}

/** The address a code may be sent to: a trimmed, lower-case mailbox, or null. */
export function codeEmailFor(member: { email: unknown }): string | null {
  const { email } = member;
  if (typeof email !== "string" || isUnusableMemberEmail(email)) return null;
  return normalizeMailbox(email);
}
