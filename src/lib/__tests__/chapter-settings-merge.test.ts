import { describe, expect, it } from "vitest";
import { mergeChapterSettings } from "@/lib/chapter-settings-merge";

describe("mergeChapterSettings", () => {
  it("changes the OTP policy without discarding unrelated chapter settings", () => {
    expect(mergeChapterSettings({ maxPerSlide: 6, publicPin: "1234" }, { requireProfileOtp: true })).toEqual({
      maxPerSlide: 6,
      publicPin: "1234",
      requireProfileOtp: true,
    });
  });

  it("merges nested settings-tab visibility key-by-key", () => {
    expect(mergeChapterSettings(
      { settingsTabVisibility: { chapter: true, presentations: true }, maxPerSlide: 6 },
      { settingsTabVisibility: { automation: false } },
    )).toEqual({
      settingsTabVisibility: { chapter: true, presentations: true, automation: false },
      maxPerSlide: 6,
    });
  });
});
