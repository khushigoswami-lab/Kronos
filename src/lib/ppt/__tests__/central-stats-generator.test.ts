import { describe, it, expect, vi } from "vitest";
vi.mock('@/lib/prisma', () => ({ prisma: {} }));
import { applyGeneratedSlideDefinitionConfig } from "../build-chapter-generated-slides";
import {
  CANONICAL_GLOBAL_STATS,
  CANONICAL_GLOBAL_TITLE,
  CANONICAL_INDIA_STATS,
  CANONICAL_INDIA_TITLE,
} from "@/lib/central-stats";

describe("applyGeneratedSlideDefinitionConfig with Central Stats (K6.1)", () => {
  const centralStats = {
    globalStats: [
      { value: "15,000", label: "Central Chapters", icon: "chapters" },
      { value: "85", label: "Central Countries", icon: "countries" },
    ],
    indiaStats: [
      { value: "2,000", label: "Central India Chapters", icon: "chapters" },
      { value: "150", label: "Central Cities", icon: "cities" },
    ],
  };

  it("SC1: slide_28_global_stats inherits central stats when hasOverride is false", () => {
    const slides: Record<string, any> = {};
    const definitions = [
      {
        slideKey: "slide_28_global_stats",
        config: { hasOverride: false },
      },
    ];

    applyGeneratedSlideDefinitionConfig(slides, definitions, { centralStats });

    expect(slides["slide_28_global_stats"]).toBeDefined();
    expect(slides["slide_28_global_stats"].hasOverride).toBe(false);
    expect(slides["slide_28_global_stats"].title).toBe(CANONICAL_GLOBAL_TITLE);
    expect(slides["slide_28_global_stats"].stats).toEqual(centralStats.globalStats);
  });

  it("SC1: slide_29_india_stats inherits central stats when config is empty", () => {
    const slides: Record<string, any> = {};
    const definitions = [
      {
        slideKey: "slide_29_india_stats",
        config: {},
      },
    ];

    applyGeneratedSlideDefinitionConfig(slides, definitions, { centralStats });

    expect(slides["slide_29_india_stats"]).toBeDefined();
    expect(slides["slide_29_india_stats"].hasOverride).toBe(false);
    expect(slides["slide_29_india_stats"].title).toBe(CANONICAL_INDIA_TITLE);
    expect(slides["slide_29_india_stats"].stats).toEqual(centralStats.indiaStats);
  });

  it("SC2: chapter custom stats win when hasOverride is true", () => {
    const slides: Record<string, any> = {};
    const customStats = [
      { value: "100", label: "Chapter Exclusive Stat", icon: "custom" },
    ];
    const definitions = [
      {
        slideKey: "slide_28_global_stats",
        config: {
          hasOverride: true,
          title: "Customized Global Stats",
          stats: customStats,
        },
      },
    ];

    applyGeneratedSlideDefinitionConfig(slides, definitions, { centralStats });

    expect(slides["slide_28_global_stats"]).toBeDefined();
    expect(slides["slide_28_global_stats"].hasOverride).toBe(true);
    expect(slides["slide_28_global_stats"].title).toBe("Customized Global Stats");
    expect(slides["slide_28_global_stats"].stats).toEqual([{ value: '100', label: 'Chapter Exclusive Stat' }]);
    expect(customStats[0].icon).toBe('custom');
  });

  it("refuses an unavailable source rather than assuming missing central data", () => {
    const slides: Record<string, any> = {};
    const definitions = [
      {
        slideKey: "slide_28_global_stats",
        config: {},
      },
    ];

    expect(() => applyGeneratedSlideDefinitionConfig(slides, definitions)).toThrow('STATS_SOURCE_UNAVAILABLE');
  });
});
