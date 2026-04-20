import { describe, it, expect } from "vitest";
import { buildDownloadFilename } from "../auto-generate/route";

describe("buildDownloadFilename", () => {
  it("formats as BNI_Kronos_Meeting_YYYY-MM-DD_HH-MM-SS.pptx (2-digit zero-padded)", () => {
    const d = new Date(2026, 3, 5, 9, 7, 3); // April 5, 2026 at 09:07:03 local
    expect(buildDownloadFilename(d)).toBe("BNI_Kronos_Meeting_2026-04-05_09-07-03.pptx");
  });

  it("handles year-end edge", () => {
    const d = new Date(2026, 11, 31, 23, 59, 59);
    expect(buildDownloadFilename(d)).toBe("BNI_Kronos_Meeting_2026-12-31_23-59-59.pptx");
  });

  it("handles midnight (zero minutes/seconds)", () => {
    const d = new Date(2026, 0, 1, 0, 0, 0);
    expect(buildDownloadFilename(d)).toBe("BNI_Kronos_Meeting_2026-01-01_00-00-00.pptx");
  });

  it("each call produces a distinct name across different seconds", () => {
    const a = buildDownloadFilename(new Date(2026, 3, 20, 21, 45, 12));
    const b = buildDownloadFilename(new Date(2026, 3, 20, 21, 45, 13));
    expect(a).not.toBe(b);
    // Alphabetical sort order matches chronological
    expect([b, a].sort()).toEqual([a, b]);
  });

  it("has no colons or characters unsafe for Windows/Mac/Linux filenames", () => {
    const name = buildDownloadFilename(new Date(2026, 3, 20, 21, 45, 12));
    expect(name).not.toMatch(/[<>:"|?*\\/]/);
  });
});
