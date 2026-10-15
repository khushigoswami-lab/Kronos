import type { MemberMatch } from "../../types/import";
import { MemberMatcher } from "./member-matcher";

/** Punctuation separates tokens; only leading titles are removed. Never score a link. */
export function normalizeRosterName(name: string): string {
  return name.toLowerCase().replace(/[\p{P}\p{S}]/gu, " ").trim()
    .replace(/^(?:(?:dr|ca|adv|mr|mrs|ms)(?:\s+|$))+/u, "")
    .replace(/\s+/gu, " ").trim();
}

export type RosterIdentity = {
  id: string; firstName: string; lastName: string; waitingForBni?: boolean;
};
export type RosterUnmatched = MemberMatch & { resolution: "ambiguous" | "new" };

export function matchRosterNames(members: RosterIdentity[], rows: Array<{ fullName: string }>): {
  matched: MemberMatch[]; unmatched: RosterUnmatched[];
} {
  const reviewer = new MemberMatcher(members, { exactThreshold: 101, fuzzyThreshold: 101 });
  const matched: MemberMatch[] = [];
  const unmatched: RosterUnmatched[] = [];
  for (const inputName of new Set(rows.map(row => row.fullName))) {
    const name = normalizeRosterName(inputName);
    const candidates = members.filter(m => name && normalizeRosterName(`${m.firstName} ${m.lastName}`) === name);
    if (candidates.length === 1) {
      const member = candidates[0];
      matched.push({ inputName, memberId: member.id, memberName: `${member.firstName} ${member.lastName}`,
        confidence: "exact", score: 100 });
      continue;
    }
    // Suggestions are hints for admins; they never select an identity or block
    // creation. Only an empty name or multiple normalized exact identities is
    // ambiguous here. Generated-email collisions are checked by the importer.
    const proposed = reviewer.matchName(inputName);
    const reviewCandidates = candidates.length > 1 ? candidates : [];
    unmatched.push({ inputName, memberId: null, memberName: null, confidence: "no_match", score: 0,
      resolution: candidates.length > 1 || !name ? "ambiguous" : "new",
      suggestions: reviewCandidates.length ? reviewCandidates.map(m => ({ memberId: m.id,
        memberName: `${m.firstName} ${m.lastName}`, score: 100 })) : proposed.memberId
        ? [{ memberId: proposed.memberId, memberName: proposed.memberName!, score: proposed.score }]
        : proposed.suggestions ?? [],
    });
  }
  return { matched, unmatched };
}

export function rosterReviewAlerts(unresolved: MemberMatch[]) {
  return unresolved.length ? [{ code: "BNI_ROSTER_REVIEW_REQUIRED", deactivationSkipped: true,
    unresolvedNames: unresolved.length,
    message: "Some BNI names have no unique identity. ALL member deactivation was skipped; chapter admin review is required." }] : [];
}
