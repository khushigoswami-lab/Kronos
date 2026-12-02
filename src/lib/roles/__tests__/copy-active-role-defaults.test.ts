// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { prepareCanonicalRoleDefaultDraft } from "../canonical-default-source";
import { createRoleDefaultManifestHash } from "../role-default-manifest";
import { copyActiveRoleDefaults } from "../role-default-versions";
import { SLIDE_CATALOG } from "@/lib/ppt-slides";
import { createManagedLayoutDocument } from "@/lib/ppt/managed-layout-catalog";

const roleJson = readFileSync(new URL("./fixtures/canonical-kronos-role-metadata.json", import.meta.url), "utf8");
const mappingJson = readFileSync(new URL("./fixtures/canonical-kronos-role-mapping-metadata.json", import.meta.url), "utf8");

describe("copyActiveRoleDefaults — starter MasterLayout seeding", () => {
  it("creates starter MasterLayouts with theme background and links SlideDefinition rows", async () => {
    const draft = prepareCanonicalRoleDefaultDraft(roleJson, mappingJson);
    const versionId = "00000000-0000-4000-8000-000000000099";
    const chapterId = "00000000-0000-4000-8000-000000000001";
    const manifestHash = createRoleDefaultManifestHash(draft);

    const storedVersion = {
      id: versionId,
      versionNumber: 1,
      createdAt: new Date("2026-10-23T00:00:00.000Z"),
      createdBy: "admin-1",
      sourceKind: "CANONICAL_CHAPTER",
      sourceReference: "kronos",
      sourceManifestHash: draft.sourceManifestHash,
      manifestHash,
      templates: draft.templates.map((t, idx) => ({
        id: `tpl-${idx}`,
        versionId,
        slug: t.slug,
        name: t.name,
        displayOrder: t.displayOrder,
        isEnabled: t.isEnabled,
        allowMultiple: t.allowMultiple,
        frequency: t.frequency,
        displayMode: t.displayMode,
        maxPerSlide: t.maxPerSlide ?? null,
        maxSlidePages: t.maxSlidePages ?? null,
        mappings: t.mappings.map((m, mIdx) => ({
          id: `map-${idx}-${mIdx}`,
          versionId,
          templateId: `tpl-${idx}`,
          slideKey: m.slideKey,
          displayOrder: m.displayOrder,
          displayMode: m.displayMode,
          templateKey: m.templateKey,
        })),
      })),
      blueprints: [],
    };

    let insertedSlides: Array<{
      id: string;
      chapterId: string;
      slideKey: string;
      templateKey: string;
      masterLayoutId: string | null;
      appliedLayoutSnapshot: unknown;
      isArchived: boolean;
    }> = [];
    let insertedMappings: Array<{ slideId: string; templateKey: string }> = [];
    let insertedLayouts: Array<{
      id: string;
      chapterId: string;
      name: string;
      document: unknown;
      schemaVersion: number;
      isArchived: boolean;
    }> = [];

    const slideDefinitionUpdateMany = vi.fn().mockResolvedValue({ count: 1 });

    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([{ fresh: true, inserted: true }]),
      chapter: {
        findUnique: vi.fn().mockResolvedValue({ roleDefaultVersionId: null }),
        update: vi.fn().mockResolvedValue({ id: chapterId }),
      },
      roleDefinition: {
        count: vi.fn().mockResolvedValue(0),
        createMany: vi.fn().mockResolvedValue({ count: draft.templates.length }),
      },
      roleSlideMapping: {
        count: vi.fn().mockResolvedValue(0),
        createMany: vi.fn().mockImplementation(async ({ data }: { data: Array<{ slideId: string; templateKey: string }> }) => {
          insertedMappings = data;
          return { count: data.length };
        }),
        findMany: vi.fn().mockImplementation(async () => insertedMappings),
      },
      chapterDesignation: { count: vi.fn().mockResolvedValue(0) },
      member: { count: vi.fn().mockResolvedValue(0) },
      platformSettings: {
        findUnique: vi.fn().mockResolvedValue({ activeRoleDefaultVersionId: versionId }),
      },
      roleDefaultVersion: {
        findUnique: vi.fn().mockResolvedValue(storedVersion),
      },
      slideDefinition: {
        findMany: vi.fn().mockImplementation(async () => insertedSlides),
        createMany: vi.fn().mockImplementation(async ({ data }: { data: Array<{ chapterId: string; slideKey: string; templateKey: string }> }) => {
          insertedSlides = data.map((row, idx) => ({
            id: `slide-${idx + 1}`,
            chapterId: row.chapterId,
            slideKey: row.slideKey,
            templateKey: row.templateKey,
            masterLayoutId: null,
            appliedLayoutSnapshot: null,
            isArchived: false,
          }));
          return { count: data.length };
        }),
        updateMany: slideDefinitionUpdateMany,
      },
      masterLayout: {
        createMany: vi.fn().mockImplementation(async ({ data }: { data: Array<{ chapterId: string; name: string; document: unknown; schemaVersion: number }> }) => {
          insertedLayouts = data.map((d, idx) => ({
            id: `layout-${idx + 1}`,
            chapterId: d.chapterId,
            name: d.name,
            document: d.document,
            schemaVersion: d.schemaVersion,
            isArchived: false,
          }));
          return { count: data.length };
        }),
        findMany: vi.fn().mockImplementation(async () => insertedLayouts),
      },
    };

    const result = await copyActiveRoleDefaults(tx as unknown as Parameters<typeof copyActiveRoleDefaults>[0], chapterId);

    expect(result.roleCount).toBe(67);
    expect(insertedSlides).toHaveLength(SLIDE_CATALOG.length);
    expect(insertedLayouts.length).toBeGreaterThan(0);

    const welcomeLayout = insertedLayouts.find((l) => l.name === "BNI — Meeting welcome");
    expect(welcomeLayout).toBeDefined();
    expect(welcomeLayout?.document).toEqual(createManagedLayoutDocument("bni-welcome-standard"));
    expect((welcomeLayout?.document as { background?: unknown })?.background).toEqual({ type: "theme" });

    expect(slideDefinitionUpdateMany).toHaveBeenCalled();
    const welcomeLinkCall = slideDefinitionUpdateMany.mock.calls.find((call) =>
      (call[0]?.where?.slideKey?.in as string[] | undefined)?.includes("slide_01_welcome"),
    );
    expect(welcomeLinkCall).toBeDefined();
    expect(welcomeLinkCall?.[0]?.data?.masterLayoutId).toBe(welcomeLayout?.id);
    expect(welcomeLinkCall?.[0]?.data?.appliedLayoutSnapshot).toEqual(welcomeLayout?.document);
  });
});
