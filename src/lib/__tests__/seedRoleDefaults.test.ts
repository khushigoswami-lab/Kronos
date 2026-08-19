import { describe, it, expect, vi, beforeEach } from "vitest";

import { SLIDE_CATALOG, DEFAULT_STARTER_SLIDE_KEYS } from "../ppt-slides";
import { seedDefaultSlides } from "../seedRoleDefaults";

/**
 * Regression for post-deploy fix #2.
 *
 * When the SLIDE_CATALOG gains new entries (e.g. slide_35b_networking_education_slides
 * and slide_80b_symposium_announcement_slides on 2026-04-27), the existing-chapter
 * sync path in `seedDefaultSlides()` previously inserted them with `isEnabled: false`
 * unconditionally. That stranded functional slides (external_pptx hand-off,
 * DESIGNATION slides) behind a hidden toggle. Sponsor-video slides should remain
 * disabled-by-default because they require an upload to be useful.
 */
describe("seedDefaultSlides — new slides on existing chapter", () => {
  const CHAPTER_ID = "00000000-0000-4000-8000-000000000001";
  let createMany: ReturnType<typeof vi.fn>;
  let findMany: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    createMany = vi.fn().mockResolvedValue({ count: 0 });
    findMany = vi.fn();
  });

  function makeMockPrisma(existingKeys: string[]) {
    findMany.mockResolvedValue(
      existingKeys.map((slideKey, i) => ({ slideKey, displayOrder: i + 1 })),
    );
    return {
      slideDefinition: {
        findMany,
        createMany,
      },
    } as unknown as Parameters<typeof seedDefaultSlides>[0];
  }

  it("enables new external_pptx slides by default", async () => {
    // Pretend every slide except the two new external_pptx slides already exists
    const externalPptxNew = SLIDE_CATALOG.filter((s) => s.templateKey === "external_pptx").map((s) => s.id);
    const existingKeys = SLIDE_CATALOG.map((s) => s.id).filter((id) => !externalPptxNew.includes(id));

    const prisma = makeMockPrisma(existingKeys);
    await seedDefaultSlides(prisma, CHAPTER_ID);

    expect(createMany).toHaveBeenCalledTimes(1);
    const call = createMany.mock.calls[0][0];
    const inserted = call.data as Array<{ slideKey: string; templateKey: string; isEnabled: boolean }>;

    for (const row of inserted) {
      if (row.templateKey === "external_pptx") {
        expect(row.isEnabled, `external_pptx ${row.slideKey} must be enabled by default`).toBe(true);
      }
    }
    // Sanity: at least one external_pptx row was actually inserted
    expect(inserted.some((r) => r.templateKey === "external_pptx")).toBe(true);
  });

  it("keeps sponsor video slides (templateKey=video) disabled by default", async () => {
    // Pretend every slide except a video slide already exists
    const videoIds = SLIDE_CATALOG.filter((s) => s.templateKey === "video").map((s) => s.id);
    const existingKeys = SLIDE_CATALOG.map((s) => s.id).filter((id) => !videoIds.includes(id));

    const prisma = makeMockPrisma(existingKeys);
    await seedDefaultSlides(prisma, CHAPTER_ID);

    const call = createMany.mock.calls[0][0];
    const inserted = call.data as Array<{ slideKey: string; templateKey: string; isEnabled: boolean }>;

    for (const row of inserted) {
      if (row.templateKey === "video") {
        expect(row.isEnabled, `video ${row.slideKey} must be disabled by default`).toBe(false);
      }
    }
    expect(inserted.some((r) => r.templateKey === "video")).toBe(true);
  });

  it("keeps the traffic-lights board disabled until TRAFFIC_LIGHT_FORMAT layout is used", async () => {
    const existingKeys = SLIDE_CATALOG.map((s) => s.id).filter((id) => id !== "slide_traffic_lights_board");
    const prisma = makeMockPrisma(existingKeys);
    await seedDefaultSlides(prisma, CHAPTER_ID);
    const inserted = createMany.mock.calls[0][0].data as Array<{ slideKey: string; isEnabled: boolean }>;
    expect(inserted).toEqual([
      expect.objectContaining({ slideKey: "slide_traffic_lights_board", isEnabled: false }),
    ]);
  });

  it("enables DESIGNATION slides by default (empty templateKey)", async () => {
    // DESIGNATION slides land with an empty templateKey in the DB; they should
    // be enabled-by-default so the chapter doesn't have to flip a toggle to use them.
    const designationIds = SLIDE_CATALOG.filter((s) => s.type === "DESIGNATION").map((s) => s.id);
    expect(designationIds.length, "catalog should contain DESIGNATION slides").toBeGreaterThan(0);
    const existingKeys = SLIDE_CATALOG.map((s) => s.id).filter((id) => !designationIds.includes(id));

    const prisma = makeMockPrisma(existingKeys);
    await seedDefaultSlides(prisma, CHAPTER_ID);

    const call = createMany.mock.calls[0][0];
    const inserted = call.data as Array<{ slideKey: string; templateKey: string; isEnabled: boolean }>;

    for (const row of inserted) {
      if (row.templateKey === "") {
        expect(row.isEnabled, `DESIGNATION ${row.slideKey} must be enabled by default`).toBe(true);
      }
    }
  });

  it("first-time seeding (chapter has no slides) creates every catalog slide, only the starter set enabled", async () => {
    const prisma = makeMockPrisma([]);
    await seedDefaultSlides(prisma, CHAPTER_ID);

    const call = createMany.mock.calls[0][0];
    const inserted = call.data as Array<{ slideKey: string; isEnabled: boolean }>;

    // Every catalog slide gets a row (so slide-manager can toggle any of them on later).
    expect(inserted.length).toBe(SLIDE_CATALOG.length);

    // Only the curated starter set lands enabled.
    const enabledKeys = inserted.filter((r) => r.isEnabled).map((r) => r.slideKey).sort();
    expect(enabledKeys).toEqual([...DEFAULT_STARTER_SLIDE_KEYS].sort());

    // Everything else lands disabled.
    for (const row of inserted) {
      expect(row.isEnabled).toBe(DEFAULT_STARTER_SLIDE_KEYS.has(row.slideKey));
    }
  });

  it("does not insert anything if all catalog slides already exist", async () => {
    const prisma = makeMockPrisma(SLIDE_CATALOG.map((s) => s.id));
    await seedDefaultSlides(prisma, CHAPTER_ID);
    expect(createMany).not.toHaveBeenCalled();
  });
});
