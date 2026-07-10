import { describe, it, expect, vi } from "vitest";
import { PATCH } from "../route";
import { PATCH as PATCH_MASTER_LAYOUT } from "@/app/api/master-layout/[id]/route";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));

// Shared fixture creation for tests that need a Chapter + one MasterLayout
// owned by it. Kept local to this file (not extracted to a test-utils
// module) since the document shape is small and specific to these cases.
async function seedChapterWithLayout(
  chapterId: string,
  layoutName: string,
  document: Record<string, unknown> = {
    version: 1,
    size: { w: 13.333, h: 7.5, unit: "in" },
    background: { type: "color", value: "#ABCDEF" },
    elements: [],
    slots: [],
  },
) {
  const chapter = await prisma.chapter.create({
    data: { id: chapterId, name: chapterId, slug: `${chapterId}-${Date.now()}`, meetingDay: "WEDNESDAY" },
  });
  const layout = await prisma.masterLayout.create({
    data: { chapterId: chapter.id, name: layoutName, document: document as any },
  });
  return { chapter, layout };
}

describe("PATCH /api/chapters/[chapterId]/active-layout", () => {
  it("writes only Chapter fields, never touches SlideDefinition", async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: "CHAPTER_ADMIN", chapterId: "chapter-1", planKeys: ["ppt"] },
    } as any);

    const { chapter, layout } = await seedChapterWithLayout("chapter-1", "L1");
    const slideBefore = await prisma.slideDefinition.create({
      data: { chapterId: chapter.id, slideKey: "slide_x", label: "X", slideType: "RULES_BASED", section: "Test", templateKey: "welcome", displayOrder: 0 },
    });

    const request = new Request("http://x", { method: "PATCH", body: JSON.stringify({ masterLayoutId: layout.id }) }) as any;
    const response = await PATCH(request, { params: Promise.resolve({ chapterId: chapter.id }) });
    expect(response.status).toBe(200);

    const updatedChapter = await prisma.chapter.findUniqueOrThrow({ where: { id: chapter.id } });
    expect(updatedChapter.activeMasterLayoutId).toBe(layout.id);
    expect(updatedChapter.activeLayoutSnapshot).toEqual(layout.document);
    expect(updatedChapter.activeLayoutAppliedAt).not.toBeNull();

    const slideAfter = await prisma.slideDefinition.findUniqueOrThrow({ where: { id: slideBefore.id } });
    expect(slideAfter.masterLayoutId).toBeNull(); // untouched

    await prisma.slideDefinition.delete({ where: { id: slideBefore.id } });
    await prisma.masterLayout.delete({ where: { id: layout.id } });
    await prisma.chapter.delete({ where: { id: chapter.id } });
  });

  it("returns 403 for a CHAPTER_ADMIN of a different chapter", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "CHAPTER_ADMIN", chapterId: "other-chapter", planKeys: ["ppt"] } } as any);
    const request = new Request("http://x", { method: "PATCH", body: JSON.stringify({ masterLayoutId: "any" }) }) as any;
    const response = await PATCH(request, { params: Promise.resolve({ chapterId: "chapter-1" }) });
    expect(response.status).toBe(403);
  });

  // Hard Rule #8 ("Publish is explicit, never automatic") — the core
  // behavioral contract of this feature. Editing a MasterLayout's document
  // after it has been applied must NOT retroactively change the chapter's
  // already-published snapshot; only a fresh PATCH to this endpoint
  // (re-clicking "Apply to all slides") may update the snapshot.
  it("does not let editing the source MasterLayout change an already-applied snapshot; re-applying does", async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: "CHAPTER_ADMIN", chapterId: "chapter-hr8", planKeys: ["ppt"] },
    } as any);

    const originalDocument = {
      version: 1,
      size: { w: 13.333, h: 7.5, unit: "in" },
      background: { type: "color", value: "#111111" },
      elements: [],
      slots: [],
    };
    const { chapter, layout } = await seedChapterWithLayout("chapter-hr8", "HR8 Layout", originalDocument);

    // Apply the layout (publish #1).
    const applyRequest1 = new Request("http://x", {
      method: "PATCH",
      body: JSON.stringify({ masterLayoutId: layout.id }),
    }) as any;
    const applyResponse1 = await PATCH(applyRequest1, { params: Promise.resolve({ chapterId: chapter.id }) });
    expect(applyResponse1.status).toBe(200);

    const afterFirstApply = await prisma.chapter.findUniqueOrThrow({ where: { id: chapter.id } });
    expect(afterFirstApply.activeLayoutSnapshot).toEqual(originalDocument);

    // Edit the same MasterLayout's document via the master-layout PATCH
    // endpoint — this must have zero effect on the chapter's snapshot.
    const editedDocument = {
      ...originalDocument,
      background: { type: "color", value: "#222222" },
    };
    const editRequest = new Request("http://x", {
      method: "PATCH",
      body: JSON.stringify({ document: editedDocument }),
    }) as any;
    vi.mocked(auth).mockResolvedValue({
      user: { role: "CHAPTER_ADMIN", chapterId: "chapter-hr8", planKeys: ["ppt"] },
    } as any);
    const editResponse = await PATCH_MASTER_LAYOUT(editRequest, { params: Promise.resolve({ id: layout.id }) });
    expect(editResponse.status).toBe(200);

    const afterEdit = await prisma.chapter.findUniqueOrThrow({ where: { id: chapter.id } });
    expect(afterEdit.activeLayoutSnapshot).toEqual(originalDocument); // UNCHANGED — still pre-edit document

    // Re-clicking apply on the now-edited layout DOES update the snapshot.
    const applyRequest2 = new Request("http://x", {
      method: "PATCH",
      body: JSON.stringify({ masterLayoutId: layout.id }),
    }) as any;
    const applyResponse2 = await PATCH(applyRequest2, { params: Promise.resolve({ chapterId: chapter.id }) });
    expect(applyResponse2.status).toBe(200);

    const afterSecondApply = await prisma.chapter.findUniqueOrThrow({ where: { id: chapter.id } });
    expect(afterSecondApply.activeLayoutSnapshot).toEqual(editedDocument);

    await prisma.masterLayout.delete({ where: { id: layout.id } });
    await prisma.chapter.delete({ where: { id: chapter.id } });
  });
});
