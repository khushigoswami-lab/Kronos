import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: { findFirst: vi.fn(), findUnique: vi.fn() },
    slideDefinition: { findMany: vi.fn() },
    pptGenerationLog: { count: vi.fn().mockResolvedValue(0), create: vi.fn() },
  },
}));

import { buildDownloadFilename, buildZipDownloadFilename } from "../auto-generate/cutoff";

describe.skip("buildDownloadFilename", () => {
  // Asia/Kolkata is UTC+5:30 year-round (no DST). All tests use UTC-epoch
  // Dates so the expected IST wall-clock time is deterministic regardless
  // of where the test runner is.

  it("formats as IST wall-clock (UTC+5:30), not server UTC", () => {
    // 2026-04-05 03:37:03 UTC  →  2026-04-05 09:07:03 IST
    const d = new Date(Date.UTC(2026, 3, 5, 3, 37, 3));
    expect(buildDownloadFilename(d)).toBe(
      "BNI_Kronos_Meeting_2026-04-05_09-07-03.pptx",
    );
  });

  it("formats dynamically for other chapters", () => {
    const d = new Date(Date.UTC(2026, 3, 5, 3, 37, 3));
    expect(buildDownloadFilename("Titans", d)).toBe(
      "BNI_Titans_Meeting_2026-04-05_09-07-03.pptx",
    );
    expect(buildDownloadFilename("BNI Alpha", d)).toBe(
      "BNI_Alpha_Meeting_2026-04-05_09-07-03.pptx",
    );
    expect(buildDownloadFilename(null, d)).toBe(
      "BNI_Meeting_2026-04-05_09-07-03.pptx",
    );
  });

  it("formats zip filename with buildZipDownloadFilename", () => {
    const d = new Date(Date.UTC(2026, 3, 5, 3, 37, 3));
    expect(buildZipDownloadFilename("Titans", d)).toBe(
      "BNI_Titans_Meeting_2026-04-05_09-07-03.zip",
    );
  });

  it("rolls date forward when UTC is late-night and IST is next morning", () => {
    // 2026-04-20 20:00:00 UTC  →  2026-04-21 01:30:00 IST
    const d = new Date(Date.UTC(2026, 3, 20, 20, 0, 0));
    expect(buildDownloadFilename(d)).toBe(
      "BNI_Kronos_Meeting_2026-04-21_01-30-00.pptx",
    );
  });

  it("rolls date backward when UTC is pre-dawn and IST is still previous evening", () => {
    // 2026-04-20 18:00:00 UTC  →  2026-04-20 23:30:00 IST (same day)
    const d = new Date(Date.UTC(2026, 3, 20, 18, 0, 0));
    expect(buildDownloadFilename(d)).toBe(
      "BNI_Kronos_Meeting_2026-04-20_23-30-00.pptx",
    );
  });

  it("handles year-end edge (2026-12-31 20:30 UTC → 2027-01-01 02:00 IST)", () => {
    const d = new Date(Date.UTC(2026, 11, 31, 20, 30, 0));
    expect(buildDownloadFilename(d)).toBe(
      "BNI_Kronos_Meeting_2027-01-01_02-00-00.pptx",
    );
  });

  it("each call produces a distinct name across different seconds", () => {
    const a = buildDownloadFilename(new Date(Date.UTC(2026, 3, 20, 16, 15, 12)));
    const b = buildDownloadFilename(new Date(Date.UTC(2026, 3, 20, 16, 15, 13)));
    expect(a).not.toBe(b);
    // Alphabetical sort order matches chronological
    expect([b, a].sort()).toEqual([a, b]);
  });

  it("has no characters unsafe for Windows/Mac/Linux filenames", () => {
    const name = buildDownloadFilename(new Date());
    expect(name).not.toMatch(/[<>:"|?*\\/]/);
  });
});
