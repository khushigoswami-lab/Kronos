import { describe, it, expect } from "vitest";
import { normalizePairIds } from "@/lib/seating/normalize-pair";

// ─── normalizePairIds — pure function unit tests ──────────────────────────────
//
// Business rule: pairs are always stored with memberAId < memberBId
// (lexicographic). This ensures (A,B) and (B,A) map to the same row and
// the @@unique([chapterId, memberAId, memberBId]) constraint catches dups.

describe("normalizePairIds", () => {
  it("keeps order when first arg is lexicographically smaller", () => {
    // "alpha" < "beta" — should come back unchanged
    const result = normalizePairIds("alpha", "beta");
    expect(result).toEqual({ memberAId: "alpha", memberBId: "beta" });
  });

  it("swaps order when first arg is lexicographically larger", () => {
    // "beta" > "alpha" — must swap so alpha ends up in memberAId
    const result = normalizePairIds("beta", "alpha");
    expect(result).toEqual({ memberAId: "alpha", memberBId: "beta" });
  });

  it("(B,A) and (A,B) normalize to identical output — duplicate detection works", () => {
    const forward = normalizePairIds("member-aaa", "member-zzz");
    const reversed = normalizePairIds("member-zzz", "member-aaa");
    // Both must produce the same canonical form
    expect(forward).toEqual(reversed);
  });

  it("is idempotent — normalizing an already-normalized pair returns the same value", () => {
    const first = normalizePairIds("member-001", "member-999");
    const second = normalizePairIds(first.memberAId, first.memberBId);
    expect(second).toEqual(first);
  });

  it("works correctly with UUID-style strings (typical real data)", () => {
    // UUIDs are lowercase hex + dashes. Lexicographic comparison is well-defined.
    const a = "11111111-0000-0000-0000-000000000000";
    const b = "22222222-0000-0000-0000-000000000000";
    // a < b — should stay in order
    expect(normalizePairIds(a, b)).toEqual({ memberAId: a, memberBId: b });
    // reversed — should swap
    expect(normalizePairIds(b, a)).toEqual({ memberAId: a, memberBId: b });
  });

  it("handles equal IDs gracefully — returns same value for both fields", () => {
    // Edge case: same ID passed as both. Neither condition a < b triggers a swap.
    const id = "same-id";
    const result = normalizePairIds(id, id);
    expect(result).toEqual({ memberAId: id, memberBId: id });
  });

  it("uses strict lexicographic comparison — uppercase letters sort before lowercase", () => {
    // 'A' (0x41) < 'a' (0x61) in ASCII / Unicode code-point order
    expect(normalizePairIds("Aardvark", "aardvark")).toEqual({
      memberAId: "Aardvark",
      memberBId: "aardvark",
    });
    expect(normalizePairIds("aardvark", "Aardvark")).toEqual({
      memberAId: "Aardvark",
      memberBId: "aardvark",
    });
  });
});
