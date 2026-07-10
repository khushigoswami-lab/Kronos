import { describe, it, expect, vi, afterEach } from "vitest";
import { POST } from "../route";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { STARTER_THEMES } from "@/lib/ppt/starter-themes";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));

// Track chapters created in each test so we can clean up regardless of
// which assertion fails.
const createdChapterIds: string[] = [];

async function seedChapter(id: string) {
  const chapter = await prisma.chapter.create({
    data: { id, name: id, slug: `${id}-${Date.now()}`, meetingDay: "WEDNESDAY" },
  });
  createdChapterIds.push(chapter.id);
  return chapter;
}

afterEach(async () => {
  while (createdChapterIds.length) {
    const id = createdChapterIds.pop()!;
    await prisma.masterLayout.deleteMany({ where: { chapterId: id } });
    await prisma.chapter.delete({ where: { id } }).catch(() => {});
  }
  vi.clearAllMocks();
});

describe("POST /api/chapters/[chapterId]/master-layout/from-starter-theme", () => {
  it("clones a starter theme's document into a brand-new chapter-owned MasterLayout", async () => {
    const chapter = await seedChapter("starter-chapter-1");
    vi.mocked(auth).mockResolvedValue({
      user: { id: "admin-1", role: "CHAPTER_ADMIN", chapterId: chapter.id, planKeys: ["ppt"] },
    } as any);

    const theme = STARTER_THEMES.find((t) => t.key === "deep-navy")!;
    const request = new Request("http://x", {
      method: "POST",
      body: JSON.stringify({ starterThemeKey: "deep-navy" }),
    }) as any;
    const response = await POST(request, { params: Promise.resolve({ chapterId: chapter.id }) });
    expect(response.status).toBe(201);

    const body = await response.json();
    expect(body.layout.chapterId).toBe(chapter.id);
    expect(body.layout.name).toBe("Deep Navy");
    expect(body.layout.document).toEqual(theme.document);

    const inDb = await prisma.masterLayout.findUnique({ where: { id: body.layout.id } });
    expect(inDb).not.toBeNull();
    expect(inDb!.chapterId).toBe(chapter.id);
  });

  it("suffixes the name on collision: 'Deep Navy' then 'Deep Navy (2)'", async () => {
    const chapter = await seedChapter("starter-chapter-2");
    vi.mocked(auth).mockResolvedValue({
      user: { id: "admin-2", role: "CHAPTER_ADMIN", chapterId: chapter.id, planKeys: ["ppt"] },
    } as any);

    const makeRequest = () =>
      new Request("http://x", {
        method: "POST",
        body: JSON.stringify({ starterThemeKey: "deep-navy" }),
      }) as any;

    const first = await POST(makeRequest(), { params: Promise.resolve({ chapterId: chapter.id }) });
    expect(first.status).toBe(201);
    const firstBody = await first.json();
    expect(firstBody.layout.name).toBe("Deep Navy");

    const second = await POST(makeRequest(), { params: Promise.resolve({ chapterId: chapter.id }) });
    expect(second.status).toBe(201);
    const secondBody = await second.json();
    expect(secondBody.layout.name).toBe("Deep Navy (2)");
  });

  it("returns 403 for a CHAPTER_ADMIN of a different chapter", async () => {
    const chapter = await seedChapter("starter-chapter-3");
    vi.mocked(auth).mockResolvedValue({
      user: { id: "admin-3", role: "CHAPTER_ADMIN", chapterId: "some-other-chapter", planKeys: ["ppt"] },
    } as any);

    const request = new Request("http://x", {
      method: "POST",
      body: JSON.stringify({ starterThemeKey: "deep-navy" }),
    }) as any;
    const response = await POST(request, { params: Promise.resolve({ chapterId: chapter.id }) });
    expect(response.status).toBe(403);
  });

  it("returns 404 for an unknown starter theme key", async () => {
    const chapter = await seedChapter("starter-chapter-4");
    vi.mocked(auth).mockResolvedValue({
      user: { id: "admin-4", role: "CHAPTER_ADMIN", chapterId: chapter.id, planKeys: ["ppt"] },
    } as any);

    const request = new Request("http://x", {
      method: "POST",
      body: JSON.stringify({ starterThemeKey: "does-not-exist" }),
    }) as any;
    const response = await POST(request, { params: Promise.resolve({ chapterId: chapter.id }) });
    expect(response.status).toBe(404);
  });

  it("clones an independent copy — editing one chapter's clone never affects another chapter's clone of the same theme", async () => {
    const chapterA = await seedChapter("starter-chapter-5a");
    const chapterB = await seedChapter("starter-chapter-5b");

    vi.mocked(auth).mockResolvedValue({
      user: { id: "admin-5a", role: "CHAPTER_ADMIN", chapterId: chapterA.id, planKeys: ["ppt"] },
    } as any);
    const reqA = new Request("http://x", {
      method: "POST",
      body: JSON.stringify({ starterThemeKey: "deep-navy" }),
    }) as any;
    const resA = await POST(reqA, { params: Promise.resolve({ chapterId: chapterA.id }) });
    const layoutA = (await resA.json()).layout;

    vi.mocked(auth).mockResolvedValue({
      user: { id: "admin-5b", role: "CHAPTER_ADMIN", chapterId: chapterB.id, planKeys: ["ppt"] },
    } as any);
    const reqB = new Request("http://x", {
      method: "POST",
      body: JSON.stringify({ starterThemeKey: "deep-navy" }),
    }) as any;
    const resB = await POST(reqB, { params: Promise.resolve({ chapterId: chapterB.id }) });
    const layoutB = (await resB.json()).layout;

    expect(layoutA.id).not.toBe(layoutB.id);

    // Mutate chapter A's cloned copy directly in the DB (simulating the
    // admin editing it via the canvas editor's save path).
    await prisma.masterLayout.update({
      where: { id: layoutA.id },
      data: {
        document: {
          ...layoutA.document,
          background: { type: "color", value: "#FF00FF" },
        },
      },
    });

    const unchangedB = await prisma.masterLayout.findUniqueOrThrow({ where: { id: layoutB.id } });
    expect(unchangedB.document).toEqual(layoutB.document); // still the original starter document
    expect((unchangedB.document as any).background.value).toBe("#0F172A");
  });
});
