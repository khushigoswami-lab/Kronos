/**
 * K1.2: the single rule for "may this user generate / download the PPT deck".
 *
 * Pure and edge-compatible so the server policy (`chapter-action.ts`, which
 * reads live database state) and the header "Download PPT" button (which only
 * has session claims) apply the exact same predicate. Never fork this rule.
 *
 * Rule (matches `ppt.generate` in `authorizeChapterAction`):
 *   - SUPER_ADMIN and CHAPTER_ADMIN: always.
 *   - LT_MEMBER: only with an ACTIVE chapter member AND a Showrunner grant, i.e. an
 *     active `showrunner` designation or the `/showrunner` allowed page.
 *   - everything else: never.
 */

import { normalizeChapterAllowedPages } from "@/lib/roles/allowed-pages";

export const SHOWRUNNER_DESIGNATION_SLUG = "showrunner";
export const SHOWRUNNER_ALLOWED_PAGE = "/showrunner";

/** True when the user holds the Showrunner grant (designation or allowed page). */
export function hasShowrunnerGrant(
  allowedPages: readonly string[] | null | undefined,
  activeDesignationSlugs: readonly string[] | null | undefined,
): boolean {
  return (
    normalizeChapterAllowedPages(allowedPages ?? []).includes(SHOWRUNNER_ALLOWED_PAGE) ||
    (activeDesignationSlugs ?? []).includes(SHOWRUNNER_DESIGNATION_SLUG)
  );
}

export interface PptGenerateActor {
  role: string | null | undefined;
  memberId?: string | null;
  /** Live ACTIVE membership in the session chapter, refreshed by auth.ts. */
  pptMemberActive?: boolean;
  allowedPages?: readonly string[] | null;
  /** Slugs of the user's ACTIVE designations in the current chapter. */
  designations?: readonly string[] | null;
}

export function canGeneratePpt(actor: PptGenerateActor): boolean {
  if (actor.role === "SUPER_ADMIN" || actor.role === "CHAPTER_ADMIN") return true;
  if (actor.role !== "LT_MEMBER") return false;
  // The server never grants a write capability to an LT account without a
  // linked member, so the button must not show for one either.
  if (!actor.memberId || actor.pptMemberActive !== true) return false;
  return hasShowrunnerGrant(actor.allowedPages, actor.designations);
}
