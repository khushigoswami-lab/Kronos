import { describe, expect, it } from "vitest";
import { describeGeneration, generationElapsed, isPptMeetingDate, type GenerationView } from "./generation-progress";

const view: GenerationView = { phase: "rendering", phaseLabel: "Rendering" };
describe("actual generation timing", () => {
  // spec 3.2 line 158: "elapsed over 1.3 x the upper estimate, or over 6 min".
  // spec 4.2 default upper estimate is 250s, so 325s is the exact boundary.
  it.each([[325_000, "Building Your Slides"], [325_001, "Taking Longer Than Usual"], [360_001, "Taking Longer Than Usual"]])("respects both long-running thresholds at %i ms", (elapsed, headline) => {
    expect(describeGeneration(view, elapsed as number).headline).toBe(headline);
  });
  it.each([
    ["RENDER_FAILED", "A slide could not be built. Try Again. If it fails again, send the reference to support."],
    ["ASSET_VALIDATION_FAILED", "Some photos or files for this deck are missing or unreadable. Check the warnings on the slides that use photos or videos, then Try Again."],
    ["ARTIFACT_TOO_LARGE", "The finished deck is larger than the 5 GB limit. Remove large videos from slides, then Try Again."],
    ["STORAGE_PRESSURE", "The server is short of storage space. Try again in a few minutes."],
    ["PACKAGE_FAILED", "The deck was built but the download file could not be created. Try Again."],
    ["BUNDLE_VALIDATION_FAILED", "The deck was built but the download file could not be created. Try Again."],
    ["ARTIFACT_INVALID", "The deck was built but the download file could not be created. Try Again."],
    ["WORKER_DISPATCH_FAILED", "The deck could not be started. Try Again."],
    ["INTERRUPTED_TWICE", "The server restarted twice while building your deck. Try Again."],
    ["HTTP_429", "Three decks are already waiting. Try again in 7 seconds (button enables itself)."],
    ["HTTP_502", "The deck service is temporarily unavailable. Try Again in a minute."],
    ["HTTP_503", "The deck service is temporarily unavailable. Try Again in a minute."],
    ["HTTP_504", "The deck service is temporarily unavailable. Try Again in a minute."],
    ["UNKNOWN", "Something went wrong while building your deck. Try Again."],
  ])("matches spec 3.2 failure table exactly for %s without exposing raw details", (errorCode, detail) => {
    // spec 3.2 lines 180-190: full reason + what-to-do, never raw server text.
    expect(describeGeneration({ ...view, phase: "error", errorCode, error: "private diagnostic", retryAfterSeconds: 7 }, 0)).toEqual({ headline: "We Couldn't Finish Your Deck", detail });
  });
  it("shows reconnecting ahead of the initial resume placeholder", () => {
    expect(describeGeneration({ ...view, phaseLabel: "Reconnecting", isResuming: true }, 0).headline).toBe("Reconnecting...");
  });
  it.each(["", "Invalid Date", "2026-02-30", "2026-02-29", "2026-13-01", "2026-04-31", "2026-8-26"])("rejects invalid meeting scope %s", (value) => {
    expect(isPptMeetingDate(value)).toBe(false);
  });
  it.each(["2026-08-26", "2024-02-29"])("accepts a real calendar date %s", (value) => {
    expect(isPptMeetingDate(value)).toBe(true);
  });
  it("uses server completion and start even when observed much later", () => {
    expect(generationElapsed({ ...view, startedAt: "2026-10-15T01:00:00Z", completedAt: "2026-10-15T01:01:05Z" }, Date.parse("2026-10-16T01:00:00Z"), 0)).toBe(65_000);
  });
  it("includes time in a hidden tab using wall time, without counting ticks", () => {
    const start = Date.parse("2026-10-15T01:00:00Z");
    expect(generationElapsed({ ...view, startedAt: new Date(start).toISOString() }, start + 300_000, start)).toBe(300_000);
  });
  it("falls back through created time, submission time and observed time", () => {
    expect(generationElapsed({ ...view, createdAt: "2026-10-15T01:00:00Z" }, Date.parse("2026-10-15T01:01:00Z"), 0)).toBe(60_000);
    expect(generationElapsed({ ...view, startedAt: "invalid", submittedAtMs: 2_000 }, 5_000, 1_000)).toBe(3_000);
    expect(generationElapsed(view, 5_000, 1_000)).toBe(4_000);
    expect(generationElapsed({ ...view, submittedAtMs: 6_000 }, 5_000, 1_000)).toBe(0);
  });
  it("does not replace a ready or failed result with a long-running headline", () => {
    expect(describeGeneration({ phase: "done", phaseLabel: "Ready" }, 999_000).headline).toBe("Your Deck Is Ready");
    expect(describeGeneration({ phase: "error", phaseLabel: "Error" }, 999_000).detail).toBe("Something went wrong while building your deck. Try Again.");
  });
  it("describes a single waiting deck and packaging before count is known", () => {
    expect(describeGeneration({ phase: "queued", phaseLabel: "Queued", queuePosition: 2 }, 0).headline).toBe("1 Deck Ahead of Yours");
    expect(describeGeneration({ phase: "packaging", phaseLabel: "Packaging" }, 0).detail).toBe("Checking the file and adding linked PowerPoint files.");
  });
  it("uses the actual retention timestamp when the deck expires", () => {
    const expiry = "2026-10-16T01:01:00Z";
    expect(describeGeneration({ phase: "error", phaseLabel: "Error", errorCode: "EXPIRED", expiresAt: expiry }, 0).detail).toBe(`Decks are kept until ${new Date(expiry).toLocaleString()}. Build it again to get a new file.`);
  });
});
