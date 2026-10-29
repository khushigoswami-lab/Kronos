/**
 * SEC-1: the ONE decision about whether a stored member email may receive mail
 * (verification codes or anything else). Pure: no Prisma, no environment, no
 * transport, no network. A usable-looking address proves neither ownership nor
 * delivery; this only removes known-unusable destinations.
 *
 * Exports exactly two functions. Do not add a second syntax check anywhere else.
 */

/**
 * The only syntax check. It accepts exactly one mailbox: ordinary mailbox characters (ASCII letters, digits and the
 * usual punctuation), an "@", and a dotted domain of ASCII letters, digits and inner hyphens. Nothing else: no
 * brackets, no whitespace, no list delimiters ("," or ";"), no trailing dot, no empty labels.
 */
const MAILBOX_SYNTAX = /^[A-Z0-9.!#$%&'*+/=?^_\x60{|}~-]+@(?:[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?\.)+[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?$/i;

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
