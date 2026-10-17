import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  CANONICAL_GLOBAL_STATS,
  CANONICAL_GLOBAL_TITLE,
  CANONICAL_INDIA_STATS,
  CANONICAL_INDIA_TITLE,
  getPlatformCentralStats,
  resolveEffectiveStatsSlideConfig,
} from "../central-stats";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    platformSettings: {
      findUnique: vi.fn(),
    },
  },
}));

describe("central-stats library", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getPlatformCentralStats", () => {
    it("returns canonical defaults when platformSettings has null stats", async () => {
      vi.mocked(prisma.platformSettings.findUnique).mockResolvedValue({
        centralGlobalStats: null,
        centralIndiaStats: null,
      } as any);

      const stats = await getPlatformCentralStats();
      expect(stats.globalStats).toEqual(CANONICAL_GLOBAL_STATS);
      expect(stats.indiaStats).toEqual(CANONICAL_INDIA_STATS);
    });

    it("returns custom platform stats when stored in DB", async () => {
      const customGlobal = [
        { value: "12,000", label: "Global Chapters", icon: "chapters" },
      ];
      const customIndia = [
        { value: "1,500", label: "India Chapters", icon: "chapters" },
      ];

      vi.mocked(prisma.platformSettings.findUnique).mockResolvedValue({
        centralGlobalStats: customGlobal,
        centralIndiaStats: customIndia,
      } as any);

      const stats = await getPlatformCentralStats();
      expect(stats.globalStats).toEqual(customGlobal);
      expect(stats.indiaStats).toEqual(customIndia);
    });

    it("falls back to canonical defaults when DB query throws", async () => {
      vi.mocked(prisma.platformSettings.findUnique).mockRejectedValue(new Error("DB Connection Error"));

      const stats = await getPlatformCentralStats();
      expect(stats.globalStats).toEqual(CANONICAL_GLOBAL_STATS);
      expect(stats.indiaStats).toEqual(CANONICAL_INDIA_STATS);
    });
  });

  describe("resolveEffectiveStatsSlideConfig", () => {
    const centralStats = {
      globalStats: [{ value: "12,000", label: "Chapters", icon: "chapters" }],
      indiaStats: [{ value: "1,500", label: "Chapters", icon: "chapters" }],
    };

    it("SC1: falls back to central stats when hasOverride is false or omitted", () => {
      const configNoOverride = { title: "Custom Title" };
      const resolved = resolveEffectiveStatsSlideConfig(
        "slide_28_global_stats",
        configNoOverride,
        centralStats
      );

      expect(resolved.hasOverride).toBe(false);
      expect(resolved.title).toBe("Custom Title");
      expect(resolved.stats).toEqual(centralStats.globalStats);
    });

    it("SC1: falls back to canonical title when title is empty and hasOverride is false", () => {
      const resolved = resolveEffectiveStatsSlideConfig(
        "slide_29_india_stats",
        {},
        centralStats
      );

      expect(resolved.hasOverride).toBe(false);
      expect(resolved.title).toBe(CANONICAL_INDIA_TITLE);
      expect(resolved.stats).toEqual(centralStats.indiaStats);
    });

    it("SC2: chapter custom stats win when hasOverride is true and stats is non-empty", () => {
      const chapterCustom = [
        { value: "9,999", label: "My Custom Metric", icon: "star" },
      ];
      const configOverride = {
        hasOverride: true,
        title: "Chapter 123 Global Stats",
        stats: chapterCustom,
      };

      const resolved = resolveEffectiveStatsSlideConfig(
        "slide_28_global_stats",
        configOverride,
        centralStats
      );

      expect(resolved.hasOverride).toBe(true);
      expect(resolved.title).toBe("Chapter 123 Global Stats");
      expect(resolved.stats).toEqual(chapterCustom);
    });

    it("falls back to central stats if hasOverride is true but stats array is empty", () => {
      const configOverrideEmpty = {
        hasOverride: true,
        stats: [],
      };

      const resolved = resolveEffectiveStatsSlideConfig(
        "slide_28_global_stats",
        configOverrideEmpty,
        centralStats
      );

      expect(resolved.hasOverride).toBe(false);
      expect(resolved.stats).toEqual(centralStats.globalStats);
    });

    it("returns unmodified config for non-stats slide keys", () => {
      const otherConfig = { some: "value" };
      const resolved = resolveEffectiveStatsSlideConfig(
        "slide_01_welcome",
        otherConfig,
        centralStats
      );

      expect(resolved).toBe(otherConfig);
    });
  });
});
