import { describe, expect, it } from "vitest";
import { describeGeneration, generationElapsed, isPptMeetingDate, type GenerationView } from "./generation-progress";

const view: GenerationView = { phase: "rendering", phaseLabel: "Rendering" };
describe("actual generation timing", () => {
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
