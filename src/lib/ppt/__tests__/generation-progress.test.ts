import { describe, expect, it } from "vitest";
import {
  describeGeneration, formatBytes, estimateRun, readRunHistory, recordRun,
  type GenerationView,
} from "../generation-progress";

const start = Date.parse("2026-10-12T10:00:00Z");
const running: GenerationView = { phase: "rendering", phaseLabel: "Rendering", startedAt: new Date(start).toISOString() };

describe("Level 1 progress", () => {
  it("distinguishes pre-admission preparation from the real queue", () => {
    expect(describeGeneration({ phase: "queued", phaseLabel: "Queued", submittedAtMs: start }, start + 4000))
      .toMatchObject({ stage: "preparing", headline: "Collecting Your Meeting Data", percent: 3 });
    expect(describeGeneration({ phase: "queued", phaseLabel: "Queued", jobId: "test", queuePosition: 1 }, start))
      .toMatchObject({ stage: "queued", headline: "You're Next in Line", percent: 5 });
    expect(describeGeneration({ phase: "queued", phaseLabel: "Queued", jobId: "test", queuePosition: 3 }, start).headline)
      .toBe("2 Decks Ahead of Yours");
  });
  it("estimates three building points using server time and caps below saving", () => {
    const values = [0, 94500, 210000].map((elapsed) => describeGeneration(running, start + elapsed).percent!);
    expect(values[0]).toBe(5);
    expect(values[1]).toBeCloseTo(46.5);
    expect(values[2]).toBeLessThan(88);
    expect(describeGeneration(running, start + 90000).timeLine).toBe("Usually takes about 3 to 4 minutes.");
    expect(describeGeneration(running, start + 90000, [{ jobId: "past", runMs: 210000 }]).timeLine).toBe("About 2 minutes left.");
    expect(describeGeneration(running, start + 150000, [{ jobId: "past", runMs: 210000 }]).timeLine).toBe("About a minute left.");
    expect(describeGeneration(running, start + 190000, [{ jobId: "past", runMs: 210000 }]).timeLine).toBe("Less than a minute left.");
  });
  it("holds its maximum across regressing clocks, long runs and lost contact", () => {
    expect(describeGeneration(running, start + 1000, [], 70).percent).toBe(70);
    expect(describeGeneration(running, start + 400000, [], 80)).toMatchObject({ stage: "slow", percent: 80, timeLine: "" });
    expect(describeGeneration({ ...running, reconnecting: true }, start + 150000, [], 45))
      .toMatchObject({ stage: "reconnecting", headline: "Reconnecting...", percent: 45, timeLine: "" });
  });
  it("starts saving at 88 and never reaches 100 until READY", () => {
    const saving = { ...running, phase: "packaging", packagingAtMs: start, slidesCount: 273 } as GenerationView;
    expect(describeGeneration(saving, start).percent).toBe(88);
    expect(describeGeneration(saving, start + 60000).percent).toBeLessThan(100);
    expect(describeGeneration({ ...saving, phase: "done", artifactSize: 162815051 }, start + 210000))
      .toMatchObject({ stage: "ready", headline: "Your Deck Is Ready", percent: 100 });
    expect(formatBytes(162815051)).toBe("163 MB");
  });
  it("uses the last five valid runs, their median, and ignores duplicate jobs", () => {
    const values = [100000, 200000, 300000, 400000, 500000, 600000].map((runMs, i) => ({ jobId: `test-${i}`, runMs }));
    expect(estimateRun(values).runMs).toBe(400000);
    expect(estimateRun([{ jobId: "tiny", runMs: 2 }, { jobId: "huge", runMs: 1800001 }]).runMs).toBe(210000);
    const store = new Map<string, string>();
    const storage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); } };
    for (const entry of values) recordRun("test", entry.jobId, entry.runMs, storage);
    recordRun("test", "test-5", 700000, storage);
    expect(readRunHistory("test", storage)).toEqual(values.slice(1));
  });
  it("tolerates corrupt JSON, malicious shapes and unavailable storage", () => {
    for (const raw of ["bad", "null", "{}", '[{"jobId":"x","runMs":"100"}]']) {
      expect(readRunHistory("test", { getItem: () => raw })).toEqual([]);
    }
    const throwing = { getItem: () => { throw new Error("unavailable"); }, setItem: () => { throw new Error("unavailable"); } };
    expect(readRunHistory("test", throwing)).toEqual([]);
    expect(() => recordRun("test", "job", 100000, throwing)).not.toThrow();
  });
  it.each([
    ["RENDER_FAILED", "A slide could not be built."],
    ["ASSET_VALIDATION_FAILED", "Some photos or files for this deck are missing or unreadable."],
    ["ARTIFACT_TOO_LARGE", "The finished deck is larger than the 5 GB limit."],
    ["STORAGE_PRESSURE", "The server is short of storage space."],
    ["HTTP_507", "The server is short of storage space."],
    ["PACKAGE_FAILED", "The deck was built but the download file could not be created."],
    ["BUNDLE_VALIDATION_FAILED", "The deck was built but the download file could not be created."],
    ["ARTIFACT_INVALID", "The deck was built but the download file could not be created."],
    ["WORKER_DISPATCH_FAILED", "The deck could not be started."],
    ["INTERRUPTED_TWICE", "The server restarted twice while building your deck."],
    ["HTTP_429", "Three decks are already waiting."],
    ["HTTP_502", "The deck service is temporarily unavailable."],
    ["HTTP_503", "The deck service is temporarily unavailable."],
    ["HTTP_504", "The deck service is temporarily unavailable."],
    ["HTTP_410", "This deck is no longer stored."],
    ["EXPIRED", "This deck is no longer stored."],
    ["UNKNOWN", "Something went wrong while building your deck."],
  ])("turns %s into safe plain language", (errorCode, reason) => {
    const result = describeGeneration({ phase: "error", phaseLabel: "Error", errorCode, error: "Traceback /private/file" }, start);
    expect(result.detail).toContain(reason);
    expect(result.detail).not.toMatch(/Traceback|private/);
    expect(result.percent).toBeNull();
  });
});
