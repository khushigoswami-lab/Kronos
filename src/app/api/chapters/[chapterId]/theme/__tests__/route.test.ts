import { describe, it, expect, vi, afterEach } from "vitest";
import { PUT, GET } from "../route";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/auth/get-session-user", () => ({
  getSessionUser: vi.fn().mockResolvedValue({ id: "user-1" }),
}));

describe("PUT /api/chapters/[chapterId]/theme", () => {
  let chapterIdToClean: string | null = null;

  afterEach(async () => {
    if (chapterIdToClean) {
      await prisma.chapterTheme.deleteMany({ where: { chapterId: chapterIdToClean } });
      await prisma.chapter.deleteMany({ where: { id: chapterIdToClean } });
      chapterIdToClean = null;
    }
  });

  // Regression guard: schema.prisma declares logo2*/logos on ChapterTheme,
  // but no migration ever added those columns to the real table — every
  // save that includes a second logo or the logos[] array 500'd. This test
  // must fail until a migration adds them.
  it("saves a second logo and the logos[] array without erroring", async () => {
    const chapterId = `theme-test-${Date.now()}`;
    chapterIdToClean = chapterId;
    await prisma.chapter.create({
      data: { id: chapterId, name: chapterId, slug: chapterId, meetingDay: "WEDNESDAY" },
    });

    vi.mocked(auth).mockResolvedValue({
      user: { role: "CHAPTER_ADMIN", chapterId, planKeys: ["ppt"] },
    } as any);

    const body = {
      logos: [
        { assetId: "asset-1", xIn: 0.5, yIn: 6.0, widthIn: 1.5, opacity: null },
        { assetId: "asset-2", xIn: 2.5, yIn: 6.0, widthIn: 1.5, opacity: 0.8 },
      ],
    };
    const request = new Request("http://x", { method: "PUT", body: JSON.stringify(body) }) as any;
    const response = await PUT(request, { params: Promise.resolve({ chapterId }) });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.data.logos).toHaveLength(2);

    const getRequest = new Request("http://x") as any;
    const getResponse = await GET(getRequest, { params: Promise.resolve({ chapterId }) });
    const getJson = await getResponse.json();
    expect(getJson.data.logos).toHaveLength(2);
  });

  it("round-trips timerFontFamily through PUT then GET", async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { id: "admin-1", role: "SUPER_ADMIN", chapterId: null, planKeys: ["ppt"] },
    } as any);
    const chapter = await prisma.chapter.create({
      data: { id: "theme-test-timerfont", name: "Timer Font Test", slug: `timerfont-${Date.now()}`, meetingDay: "WEDNESDAY" },
    });

    const putRequest = new Request(`http://x/api/chapters/${chapter.id}/theme`, {
      method: "PUT",
      body: JSON.stringify({ timerFontFamily: "Poppins" }),
    }) as any;
    const putResponse = await PUT(putRequest, { params: Promise.resolve({ chapterId: chapter.id }) });
    expect(putResponse.status).toBe(200);
    const putBody = await putResponse.json();
    expect(putBody.data.timerFontFamily).toBe("Poppins");

    const getRequest = new Request(`http://x/api/chapters/${chapter.id}/theme`) as any;
    const getResponse = await GET(getRequest, { params: Promise.resolve({ chapterId: chapter.id }) });
    const getBody = await getResponse.json();
    expect(getBody.data.timerFontFamily).toBe("Poppins");

    await prisma.chapterTheme.deleteMany({ where: { chapterId: chapter.id } });
    await prisma.chapter.delete({ where: { id: chapter.id } });
  });
});
