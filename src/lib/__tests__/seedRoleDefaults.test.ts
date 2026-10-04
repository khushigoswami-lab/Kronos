import { describe, it, expect, vi, beforeEach } from "vitest";
import { Prisma } from "@prisma/client";

import { SLIDE_CATALOG, DEFAULT_STARTER_SLIDE_KEYS } from "../ppt-slides";
import { seedDefaultSlides } from "../seedRoleDefaults";
import { createManagedLayoutDocument } from "../ppt/managed-layout-catalog";
import { masterLayoutDocumentSchema, type MasterLayoutDocument } from "../ppt/master-layout";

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
  let updateMany: ReturnType<typeof vi.fn>;
  let roleSlideMappingFindMany: ReturnType<typeof vi.fn>;
  let masterLayoutCreateMany: ReturnType<typeof vi.fn>;
  let masterLayoutFindMany: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    createMany = vi.fn().mockResolvedValue({ count: 0 });
    findMany = vi.fn();
    updateMany = vi.fn().mockResolvedValue({ count: 0 });
    roleSlideMappingFindMany = vi.fn().mockResolvedValue([]);
    masterLayoutCreateMany = vi.fn().mockResolvedValue({ count: 0 });
    masterLayoutFindMany = vi.fn().mockResolvedValue([]);
  });

  interface MockSlideRow {
    id: string;
    chapterId: string;
    slideKey: string;
    templateKey: string;
    masterLayoutId: string | null;
    appliedLayoutSnapshot: unknown;
    isArchived: boolean;
  }

  interface MockRoleSlideMappingRow {
    slideId: string;
    templateKey: string | null;
  }

  interface MockMasterLayoutRow {
    id: string;
    chapterId: string;
    name: string;
    document: unknown;
    schemaVersion?: number;
    isArchived?: boolean;
  }

  interface MockPrismaOptions {
    createdSlides?: MockSlideRow[];
    roleMappings?: MockRoleSlideMappingRow[];
    masterLayouts?: MockMasterLayoutRow[];
  }

  function makeMockPrisma(existingKeys: string[], options?: MockPrismaOptions) {
    findMany.mockImplementation(async (args?: { select?: Record<string, boolean> }) => {
      if (args?.select?.displayOrder !== undefined) {
        return existingKeys.map((slideKey, i) => ({ slideKey, displayOrder: i + 1 }));
      }
      if (options?.createdSlides) {
        return options.createdSlides;
      }
      return SLIDE_CATALOG.map((s, index) => ({
        id: `slide-id-${index + 1}`,
        chapterId: CHAPTER_ID,
        slideKey: s.id,
        templateKey: s.templateKey ?? "",
        masterLayoutId: null,
        appliedLayoutSnapshot: null,
        isArchived: false,
      }));
    });

    if (options?.roleMappings) {
      roleSlideMappingFindMany.mockResolvedValue(options.roleMappings);
    } else {
      roleSlideMappingFindMany.mockResolvedValue([]);
    }

    if (options?.masterLayouts) {
      masterLayoutFindMany.mockResolvedValue(options.masterLayouts);
    } else {
      masterLayoutFindMany.mockImplementation(async () => {
        const createdData = (masterLayoutCreateMany.mock.calls[0]?.[0]?.data ?? []) as Array<{
          chapterId: string;
          name: string;
          document: unknown;
          schemaVersion?: number;
        }>;
        return createdData.map((d, idx) => ({
          id: `layout-${idx + 1}`,
          chapterId: d.chapterId,
          name: d.name,
          document: d.document,
          schemaVersion: d.schemaVersion ?? 1,
          isArchived: false,
        }));
      });
    }

    return {
      slideDefinition: {
        findMany,
        createMany,
        updateMany,
      },
      roleSlideMapping: {
        findMany: roleSlideMappingFindMany,
      },
      masterLayout: {
        createMany: masterLayoutCreateMany,
        findMany: masterLayoutFindMany,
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

  it("first-time seeding creates ready per-family master layouts and binds exact immutable applied snapshots", async () => {
    const prisma = makeMockPrisma([]);
    await seedDefaultSlides(prisma, CHAPTER_ID);

    expect(masterLayoutCreateMany).toHaveBeenCalledTimes(1);
    const mlCall = masterLayoutCreateMany.mock.calls[0][0];
    expect(mlCall.skipDuplicates).toBe(true);

    const createdLayouts = mlCall.data as Array<{
      chapterId: string;
      name: string;
      document: MasterLayoutDocument;
      schemaVersion: number;
    }>;
    expect(createdLayouts.length).toBeGreaterThan(0);

    for (const layout of createdLayouts) {
      expect(layout.chapterId).toBe(CHAPTER_ID);
      expect(layout.name).toMatch(/^BNI — /);
      expect(layout.schemaVersion).toBe(1);
      expect(masterLayoutDocumentSchema.safeParse(layout.document).success).toBe(true);
    }

    expect(updateMany).toHaveBeenCalled();
    for (const updateCall of updateMany.mock.calls) {
      const args = updateCall[0];
      expect(args.where.chapterId).toBe(CHAPTER_ID);
      expect(args.where.masterLayoutId).toBeNull();
      expect(args.where.appliedLayoutSnapshot).toEqual({ equals: Prisma.DbNull });
      expect(args.where.isArchived).toBe(false);
      expect(args.data.masterLayoutId).toMatch(/^layout-\d+$/);

      const snapshot = args.data.appliedLayoutSnapshot as MasterLayoutDocument;
      expect(masterLayoutDocumentSchema.safeParse(snapshot).success).toBe(true);
      expect(snapshot.meta?.managedLayout?.chromeMode).toBeDefined();
    }
  });

  it("scopes all slideDefinition, roleSlideMapping, and masterLayout operations to chapterId", async () => {
    const prisma = makeMockPrisma([]);
    await seedDefaultSlides(prisma, CHAPTER_ID);

    // slideDefinition.createMany
    const slideCreateArgs = createMany.mock.calls[0][0];
    expect(slideCreateArgs.skipDuplicates).toBe(true);
    for (const row of slideCreateArgs.data as Array<{ chapterId: string }>) {
      expect(row.chapterId).toBe(CHAPTER_ID);
    }

    // slideDefinition.findMany
    for (const call of findMany.mock.calls) {
      expect(call[0].where.chapterId).toBe(CHAPTER_ID);
    }

    // roleSlideMapping.findMany
    expect(roleSlideMappingFindMany).toHaveBeenCalledWith({
      where: { chapterId: CHAPTER_ID },
      select: { slideId: true, templateKey: true },
    });

    // masterLayout.createMany
    const mlCreateArgs = masterLayoutCreateMany.mock.calls[0][0];
    expect(mlCreateArgs.skipDuplicates).toBe(true);
    for (const row of mlCreateArgs.data as Array<{ chapterId: string }>) {
      expect(row.chapterId).toBe(CHAPTER_ID);
    }

    // masterLayout.findMany
    expect(masterLayoutFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          chapterId: CHAPTER_ID,
          isArchived: false,
        }),
      }),
    );

    // slideDefinition.updateMany
    for (const updateCall of updateMany.mock.calls) {
      expect(updateCall[0].where.chapterId).toBe(CHAPTER_ID);
    }
  });

  it("retains collision or modified existing document without overwriting or binding", async () => {
    const baseWelcome = createManagedLayoutDocument("bni-welcome-standard");
    const modifiedWelcomeDoc = {
      ...baseWelcome,
      background: { type: "color" as const, value: "#999999" },
    };

    const prisma = makeMockPrisma([], {
      masterLayouts: [
        {
          id: "collided-modified-layout-id",
          chapterId: CHAPTER_ID,
          name: "BNI — Meeting welcome",
          document: modifiedWelcomeDoc,
          schemaVersion: 1,
          isArchived: false,
        },
      ],
    });

    await seedDefaultSlides(prisma, CHAPTER_ID);

    for (const updateCall of updateMany.mock.calls) {
      const args = updateCall[0];
      expect(args.data.masterLayoutId).not.toBe("collided-modified-layout-id");
      expect(args.where.slideKey.in).not.toContain("slide_01_welcome");
    }
  });

  it("excludes preexisting linked or archived rows from starter master layout binding", async () => {
    const customSlides = SLIDE_CATALOG.map((s, index) => ({
      id: `slide-id-${index + 1}`,
      chapterId: CHAPTER_ID,
      slideKey: s.id,
      templateKey: s.templateKey ?? "",
      masterLayoutId: null as string | null,
      appliedLayoutSnapshot: null as unknown,
      isArchived: false,
    }));

    // Slide 1 has existing masterLayoutId
    customSlides[0].masterLayoutId = "custom-master-id-123";
    // Slide 2 has existing appliedLayoutSnapshot
    customSlides[1].appliedLayoutSnapshot = { version: 1 };
    // Slide 3 is archived
    customSlides[2].isArchived = true;

    const excludedSlideKeys = [
      customSlides[0].slideKey,
      customSlides[1].slideKey,
      customSlides[2].slideKey,
    ];

    const prisma = makeMockPrisma([], {
      createdSlides: customSlides,
    });

    await seedDefaultSlides(prisma, CHAPTER_ID);

    for (const updateCall of updateMany.mock.calls) {
      const targetKeys = updateCall[0].where.slideKey.in as string[];
      for (const excludedKey of excludedSlideKeys) {
        expect(targetKeys).not.toContain(excludedKey);
      }
    }
  });

  it("performs no master layout writes on repeated sync for an existing chapter", async () => {
    const prisma = makeMockPrisma(SLIDE_CATALOG.map((s) => s.id));
    await seedDefaultSlides(prisma, CHAPTER_ID);

    expect(masterLayoutCreateMany).not.toHaveBeenCalled();
    expect(masterLayoutFindMany).not.toHaveBeenCalled();
    expect(roleSlideMappingFindMany).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("performs no master layout writes when existing chapter syncs new catalog slides", async () => {
    const prisma = makeMockPrisma(["slide_01_welcome"]);
    await seedDefaultSlides(prisma, CHAPTER_ID);

    expect(createMany).toHaveBeenCalledTimes(1); // new slides added
    expect(masterLayoutCreateMany).not.toHaveBeenCalled();
    expect(masterLayoutFindMany).not.toHaveBeenCalled();
    expect(roleSlideMappingFindMany).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("applies role mapping templateKey over slide definition during first-time seeding", async () => {
    const prisma = makeMockPrisma([], {
      roleMappings: [
        {
          slideId: "slide_04_president_announcement_1",
          templateKey: "multi_person",
        },
      ],
    });

    await seedDefaultSlides(prisma, CHAPTER_ID);

    const multiPersonUpdate = updateMany.mock.calls.find((call) =>
      (call[0].where.slideKey.in as string[]).includes("slide_04_president_announcement_1"),
    );
    expect(multiPersonUpdate).toBeDefined();
    const snapshot = multiPersonUpdate![0].data.appliedLayoutSnapshot as MasterLayoutDocument;
    expect(snapshot.templateKey).toBe("multi_person");
  });
});
