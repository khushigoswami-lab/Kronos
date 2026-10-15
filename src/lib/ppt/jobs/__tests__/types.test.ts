import { describe, expect, it } from "vitest";
import { parsePptJobStatus } from "../types";

const status = {
  jobId: "11111111-1111-4111-8111-111111111111", chapterId: "fixture",
  status: "READY", phase: "ready", queuePosition: null, slidesCount: 2,
  slideKeys: ["before", "after"], filename: "deck.zip", artifactSize: 12,
  etag: "etag", createdAt: "2026-10-09T10:00:00Z", startedAt: null,
  completedAt: "2026-10-09T10:00:01Z", expiresAt: "2026-10-10T10:00:01Z", error: null,
};

describe("PPT warning union", () => {
  it("retains mixed codes on the same base key without dropping optional cutoffs or accepting private extra keys", () => {
    const warnings = [
      { code: "ATTACHMENT_MISSING", slideKey: "member", label: "Linked Deck",
        reason: "Its linked PowerPoint file is missing.", cutoffDate: "2026-12-31T16:11:00.000Z" },
      { code: "SLIDE_OMITTED", slideKey: "member", label: "Broken Overflow",
        reason: "The slide could not be built.", cutoffDate: "2026-12-31T16:11:00.000Z" },
      { code: "MEMBERSHIP_TENURE_BLOCKED", slideKey: "member", label: "Present Member",
        reason: "The existing membership tenure does not match the current member tenure." },
      { code: "CHAMPION_PAGE_CAP_EXCEEDED", slideKey: "champions", configuredCap: 1, requiredPages: 2 },
    ];
    const parsed = parsePptJobStatus({ ...status, slideKeys: ["member"], slidesCount: 1, warnings });
    expect(parsed.warnings).toEqual(warnings);
    expect(parsed.slideKeys).toEqual(["member"]);
    expect(parsed.filename).toBe("deck.zip");
    for (const warning of warnings) {
      expect(() => parsePptJobStatus({ ...status, warnings: [{ ...warning, rawShapes: [] }] })).toThrow();
    }
  });
  it.each(["2026-12-31", "2026-12-31T16:11:00.000Z"])("retains the server cutoff %s", (cutoffDate) => {
    const warning = { code: "SLIDE_OMITTED", slideKey: "bad", label: "Test Slide",
      reason: "The slide could not be built.", cutoffDate };
    expect(parsePptJobStatus({ ...status, warnings: [warning] }).warnings).toEqual([warning]);
    for (const invalid of [null, 42, {}, ""]) {
      expect(() => parsePptJobStatus({ ...status, warnings: [{ ...warning, cutoffDate: invalid }] })).toThrow();
    }
  });
  it.each(["SLIDE_OMITTED", "SLIDE_SKIPPED_MISSING_MEDIA", "SLIDE_NOT_IN_DECK_ORDER", "ATTACHMENT_MISSING", "MEMBERSHIP_TENURE_BLOCKED"])(
    "preserves %s with its label and reason", (code) => {
      const warning = { code, slideKey: "bad", label: "Test Slide", reason: "Its layout is missing." };
      expect(parsePptJobStatus({ ...status, warnings: [warning] }).warnings).toEqual([warning]);
    },
  );
  it("unknown future fields cannot invalidate a downloadable job", () => {
    expect(parsePptJobStatus({ ...status, warnings: [{
      code: "FUTURE_WARNING", slideKey: "test", label: "Test Slide",
      privatePath: "/private/member.jpg", detail: { newSchema: true },
    }] }).warnings).toEqual([{ code: "FUTURE_WARNING", slideKey: "test", label: "Test Slide" }]);
    expect(parsePptJobStatus({ ...status, warnings: [{ code: "FUTURE_WARNING", slideKey: 4, label: null }] }).warnings)
      .toEqual([{ code: "FUTURE_WARNING" }]);
  });
  it("known owned keys and status identity stay strict", () => {
    const warning = { code: "SLIDE_OMITTED", slideKey: "bad", label: "Test Slide", reason: "Its layout is missing." };
    expect(() => parsePptJobStatus({ ...status, warnings: [{ ...warning, privatePath: "/private" }] })).toThrow();
    expect(() => parsePptJobStatus({ ...status, warnings: [{ ...warning, reason: null }] })).toThrow();
    expect(() => parsePptJobStatus({ ...status, jobId: "invalid", warnings: [{ code: "FUTURE" }] })).toThrow();
    expect(() => parsePptJobStatus({ ...status, chapterId: null, warnings: [{ code: "FUTURE" }] })).toThrow();
    expect(() => parsePptJobStatus({ ...status, internalPath: "/private", warnings: [] })).toThrow();
  });
});
