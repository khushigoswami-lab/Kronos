import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  authorizePptChapterAction: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  authorizePptChapterAction: mocks.authorizePptChapterAction,
}));

import { GET } from "../route";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";

describe("GET /api/ppt/preview-slide/[slideKey]", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    mocks.authorizePptChapterAction.mockImplementation(
      async (_session: unknown, chapterId: string) => ({ ok: true, chapterId }),
    );
    vi.mocked(auth).mockResolvedValue({
      user: { id: "u1", role: "SUPER_ADMIN", chapterId: null },
    } as never);
    if (!process.env.PPT_SERVICE_URL?.trim()) {
      process.env.PPT_SERVICE_URL = "http://127.0.0.1:5051";
    }
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("sends chapter_id and the resolved chapter-active layout to ppt-service", async () => {
    const chapter = await prisma.chapter.create({
      data: { name: "Preview Test Chapter", slug: `preview-test-${Date.now()}`, meetingDay: "WEDNESDAY" },
    });
    const doc = {
      version: 1,
      size: { w: 13.333, h: 7.5, unit: "in" },
      background: { type: "color", value: "#CF202E" },
      elements: [],
      slots: [],
    };
    const layout = await prisma.masterLayout.create({
      data: { chapterId: chapter.id, name: "Applied", document: doc },
    });
    await prisma.chapter.update({
      where: { id: chapter.id },
      data: { activeMasterLayoutId: layout.id, activeLayoutSnapshot: doc, activeLayoutAppliedAt: new Date() },
    });
    const slide = await prisma.slideDefinition.create({
      data: {
        chapterId: chapter.id, slideKey: "slide_welcome", label: "Welcome", slideType: "RULES_BASED",
        section: "Test", templateKey: "welcome", displayOrder: 0,
      },
    });

    let capturedBody: Record<string, unknown> | null = null;
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (typeof url === "string" && url.includes("/meeting-data")) {
        return new Response(JSON.stringify({ slides: {} }), { status: 200 });
      }
      if (typeof url === "string" && url.includes("/preview-slide")) {
        capturedBody = JSON.parse(init?.body as string);
        return new Response(new ArrayBuffer(4), { status: 200, headers: { "Content-Type": "image/png" } });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    }) as typeof fetch;

    const request = new NextRequest(`http://x/api/ppt/preview-slide/slide_welcome?chapterId=${chapter.id}`);
    const response = await GET(request, { params: Promise.resolve({ slideKey: "slide_welcome" }) });
    expect(response.status).toBe(200);

    expect(capturedBody).not.toBeNull();
    expect(capturedBody!.chapter_id).toBe(chapter.id);
    expect(capturedBody!).not.toHaveProperty("kronos_chapter_id");
    expect(capturedBody!.resolved_layouts).toEqual({
      slide_welcome: { ...doc, templateKey: "welcome" },
    });

    await prisma.slideDefinition.delete({ where: { id: slide.id } });
    await prisma.chapter.update({ where: { id: chapter.id }, data: { activeMasterLayoutId: null } });
    await prisma.masterLayout.delete({ where: { id: layout.id } });
    await prisma.chapter.delete({ where: { id: chapter.id } });
  });

  it("sends resolved_layouts as null for a chapter with no applied layout (true blank)", async () => {
    const chapter = await prisma.chapter.create({
      data: { name: "Blank Preview Test Chapter", slug: `blank-preview-test-${Date.now()}`, meetingDay: "WEDNESDAY" },
    });
    const slide = await prisma.slideDefinition.create({
      data: {
        chapterId: chapter.id, slideKey: "slide_welcome", label: "Welcome", slideType: "RULES_BASED",
        section: "Test", templateKey: "welcome", displayOrder: 0,
      },
    });

    let capturedBody: Record<string, unknown> | null = null;
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (typeof url === "string" && url.includes("/meeting-data")) {
        return new Response(JSON.stringify({ slides: {} }), { status: 200 });
      }
      if (typeof url === "string" && url.includes("/preview-slide")) {
        capturedBody = JSON.parse(init?.body as string);
        return new Response(new ArrayBuffer(4), { status: 200, headers: { "Content-Type": "image/png" } });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    }) as typeof fetch;

    const request = new NextRequest(`http://x/api/ppt/preview-slide/slide_welcome?chapterId=${chapter.id}`);
    await GET(request, { params: Promise.resolve({ slideKey: "slide_welcome" }) });

    expect(capturedBody).not.toBeNull();
    expect(capturedBody!.chapter_id).toBe(chapter.id);
    expect(capturedBody!.resolved_layouts).toEqual({ slide_welcome: null });

    await prisma.slideDefinition.delete({ where: { id: slide.id } });
    await prisma.chapter.delete({ where: { id: chapter.id } });
  });

  it("forces welcome chapter_name and next meeting date from the chapter, not shared meeting-data", async () => {
    const chapter = await prisma.chapter.create({
      data: {
        name: "Kronos",
        slug: `welcome-name-${Date.now()}`,
        meetingDay: "WEDNESDAY",
      },
    });
    const slide = await prisma.slideDefinition.create({
      data: {
        chapterId: chapter.id,
        slideKey: "slide_01_welcome",
        label: "Welcome",
        slideType: "STATIC",
        section: "Opening",
        templateKey: "welcome",
        displayOrder: 1,
      },
    });

    let capturedBody: Record<string, unknown> | null = null;
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (typeof url === "string" && url.includes("/meeting-data")) {
        return new Response(
          JSON.stringify({
            slides: {
              slide_01_welcome: { chapter_name: "Test", date: "09 September 2026" },
            },
          }),
          { status: 200 },
        );
      }
      if (typeof url === "string" && url.includes("/preview-slide")) {
        capturedBody = JSON.parse(init?.body as string);
        return new Response(new ArrayBuffer(4), {
          status: 200,
          headers: { "Content-Type": "image/png" },
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    }) as typeof fetch;

    const request = new NextRequest(
      `http://x/api/ppt/preview-slide/slide_01_welcome?chapterId=${chapter.id}`,
    );
    const response = await GET(request, {
      params: Promise.resolve({ slideKey: "slide_01_welcome" }),
    });
    expect(response.status).toBe(200);
    expect(capturedBody).not.toBeNull();
    expect((capturedBody!.data as Record<string, unknown>).chapter_name).toBe("Kronos");
    expect((capturedBody!.data as Record<string, unknown>).chapter_name).not.toBe("Test");
    expect((capturedBody!.data as Record<string, unknown>).date).not.toBe("09 September 2026");
    expect((capturedBody!.data as Record<string, unknown>).date).toMatch(
      /^\d{1,2} - \w+ - \d{4}$/,
    );

    await prisma.slideDefinition.delete({ where: { id: slide.id } });
    await prisma.chapter.delete({ where: { id: chapter.id } });
  });
});
