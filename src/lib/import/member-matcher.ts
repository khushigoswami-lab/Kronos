/**
 * Member Matching System
 *
 * Matches imported member names from BNI Connect reports
 * to existing members in the database.
 */

import type {
  MemberMatch,
  MatchConfidence,
  MatchResult,
} from "@/types/import";
import {
  normalizeName,
  nameMatchScore,
  findBestMatches,
  type MatchCandidate,
} from "./fuzzy-match";

export interface DatabaseMember {
  id: string;
  firstName: string;
  lastName: string;
  email?: string;
  company?: string;
}

export interface MatcherConfig {
  exactThreshold?: number; // Score >= this is "exact" match (default: 95)
  fuzzyThreshold?: number; // Score >= this is "fuzzy" match (default: 80)
  minSuggestionScore?: number; // Minimum score for suggestions (default: 50)
  maxSuggestions?: number; // Max suggestions for unmatched names (default: 3)
}

const DEFAULT_CONFIG: Required<MatcherConfig> = {
  exactThreshold: 95,
  fuzzyThreshold: 100, // Exact match only — no fuzzy matching
  minSuggestionScore: 50,
  maxSuggestions: 3,
};

/**
 * Member Matcher class for matching imported names to database members
 */
export class MemberMatcher {
  private members: MatchCandidate[];
  private nameIndex: Map<string, MatchCandidate>;
  private config: Required<MatcherConfig>;

  constructor(members: DatabaseMember[], config: MatcherConfig = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };

    // Convert database members to match candidates
    this.members = members.map((m) => ({
      id: m.id,
      name: `${m.firstName} ${m.lastName}`.trim(),
      firstName: m.firstName,
      lastName: m.lastName,
    }));

    // Build name index for fast exact lookups
    this.nameIndex = new Map();
    for (const member of this.members) {
      const normalized = normalizeName(member.name);
      this.nameIndex.set(normalized, member);

      // Also index first+last separately normalized
      const altKey = normalizeName(`${member.firstName}${member.lastName}`);
      if (!this.nameIndex.has(altKey)) {
        this.nameIndex.set(altKey, member);
      }
    }
  }

  /**
   * Match a single name to a member
   */
  matchName(inputName: string): MemberMatch {
    const normalized = normalizeName(inputName);

    // Fast exact match lookup
    const exactMatch = this.nameIndex.get(normalized);
    if (exactMatch) {
      return {
        inputName,
        memberId: exactMatch.id,
        memberName: exactMatch.name,
        confidence: "exact",
        score: 100,
      };
    }

    // Try fuzzy matching
    const matches = findBestMatches(inputName, this.members, {
      maxResults: this.config.maxSuggestions + 1,
      minScore: this.config.minSuggestionScore,
      exactThreshold: this.config.exactThreshold,
    });

    if (matches.length === 0) {
      return {
        inputName,
        memberId: null,
        memberName: null,
        confidence: "no_match",
        score: 0,
        suggestions: [],
      };
    }

    const bestMatch = matches[0];
    const confidence = this.getConfidence(bestMatch.score);

    if (confidence === "no_match") {
      // Return suggestions for manual review
      return {
        inputName,
        memberId: null,
        memberName: null,
        confidence: "no_match",
        score: bestMatch.score,
        suggestions: matches.slice(0, this.config.maxSuggestions).map((m) => ({
          memberId: m.candidate.id,
          memberName: m.candidate.name,
          score: m.score,
        })),
      };
    }

    return {
      inputName,
      memberId: bestMatch.candidate.id,
      memberName: bestMatch.candidate.name,
      confidence,
      score: bestMatch.score,
      suggestions:
        confidence === "fuzzy"
          ? matches.slice(1, this.config.maxSuggestions + 1).map((m) => ({
              memberId: m.candidate.id,
              memberName: m.candidate.name,
              score: m.score,
            }))
          : undefined,
    };
  }

  /**
   * Match multiple names and return aggregated results
   */
  matchNames(names: string[]): MatchResult {
    const matched: MemberMatch[] = [];
    const unmatched: MemberMatch[] = [];
    const uniqueNames = [...new Set(names.filter(Boolean))];

    for (const name of uniqueNames) {
      const result = this.matchName(name);
      if (result.confidence === "no_match") {
        unmatched.push(result);
      } else {
        matched.push(result);
      }
    }

    return {
      matched,
      unmatched,
      matchRate:
        uniqueNames.length > 0
          ? Math.round((matched.length / uniqueNames.length) * 100)
          : 100,
    };
  }

  /**
   * Match names from parsed report data
   */
  matchFromPalms(
    members: Array<{ fullName: string }>
  ): MatchResult & { memberIdMap: Map<string, string> } {
    const names = members.map((m) => m.fullName);
    const result = this.matchNames(names);

    // Create a map from input name to member ID for easy lookup
    const memberIdMap = new Map<string, string>();
    for (const match of result.matched) {
      if (match.memberId) {
        memberIdMap.set(normalizeName(match.inputName), match.memberId);
      }
    }

    return { ...result, memberIdMap };
  }

  /**
   * Match names from slips audit aggregated data
   * Filters out external members (not in chapter)
   */
  matchFromSlips(
    aggregated: Array<{ memberName: string }>
  ): MatchResult & { memberIdMap: Map<string, string> } {
    const names = aggregated.map((m) => m.memberName);
    const result = this.matchNames(names);

    const memberIdMap = new Map<string, string>();
    for (const match of result.matched) {
      if (match.memberId) {
        memberIdMap.set(normalizeName(match.inputName), match.memberId);
      }
    }

    return { ...result, memberIdMap };
  }

  /**
   * Match sponsor names from sponsor report
   */
  matchFromSponsors(
    sponsors: Array<{ sponsorName: string }>
  ): MatchResult & { memberIdMap: Map<string, string> } {
    const names = sponsors.map((s) => s.sponsorName);
    const result = this.matchNames(names);

    const memberIdMap = new Map<string, string>();
    for (const match of result.matched) {
      if (match.memberId) {
        memberIdMap.set(normalizeName(match.inputName), match.memberId);
      }
    }

    return { ...result, memberIdMap };
  }

  /**
   * Determine confidence level from score
   */
  private getConfidence(score: number): MatchConfidence {
    if (score >= this.config.exactThreshold) {
      return "exact";
    }
    if (score >= this.config.fuzzyThreshold) {
      return "fuzzy";
    }
    return "no_match";
  }

  /**
   * Get the number of indexed members
   */
  get memberCount(): number {
    return this.members.length;
  }

  /**
   * Check if a specific member name exists (exact match)
   */
  hasExactMatch(name: string): boolean {
    return this.nameIndex.has(normalizeName(name));
  }

  /**
   * Get member by exact name match
   */
  getByName(name: string): MatchCandidate | undefined {
    return this.nameIndex.get(normalizeName(name));
  }
}

/**
 * Factory function to create a matcher from database query results
 */
export function createMatcher(
  members: DatabaseMember[],
  config?: MatcherConfig
): MemberMatcher {
  return new MemberMatcher(members, config);
}

/**
 * Quick utility to match a single name
 */
export function matchSingleName(
  inputName: string,
  members: DatabaseMember[],
  config?: MatcherConfig
): MemberMatch {
  const matcher = new MemberMatcher(members, config);
  return matcher.matchName(inputName);
}
