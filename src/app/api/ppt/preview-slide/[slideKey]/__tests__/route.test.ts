// @vitest-environment node
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  authorizePptChapterAction: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  authorizePptChapterAction: mocks.authorizePptChapterAction,
}));

import { GET } from "../route";
import { auth } from "@/lib/auth";

const fixtureUrl = process.env.PPT_PREVIEW_TEST_DATABASE_URL;

function ownedLoopbackFixture(url: string): string {
  const address = new URL(url);
  if (address.protocol !== "postgresql:" || address.hostname !== "127.0.0.1" || address.pathname !== "/attempt_fixture") {
    throw new Error("PPT_PREVIEW_TEST_DATABASE_URL must be the owned loopback attempt_fixture database");
  }
  if (process.env.DATABASE_URL !== url) {
    throw new Error("DATABASE_URL must exactly match PPT_PREVIEW_TEST_DATABASE_URL for this fixture");
  }
  return address.toString();
}

const fixturePrisma = fixtureUrl
  ? new PrismaClient({ datasources: { db: { url: ownedLoopbackFixture(fixtureUrl) } } })
  : null;
const createdChapterIds = new Set<string>();

describe.skipIf(!fixtureUrl)("GET /api/ppt/preview-slide/[slideKey] on owned PostgreSQL", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.authorizePptChapterAction.mockImplementation(
      async (_session: unknown, chapterId: string) => ({ ok: true, chapterId }),
    );
    vi.mocked(auth).mockResolvedValue({
      user: { id: "preview-fixture-user", role: "SUPER_ADMIN", chapterId: null },
    } as never);
  });

  afterEach(async () => {
    global.fetch = originalFetch;
    for (const chapterId of createdChapterIds) {
      await fixturePrisma!.chapter.delete({ where: { id: chapterId } }).catch(() => undefined);
    }
    createdChapterIds.clear();
  });

  afterAll(async () => {
    await fixturePrisma?.$disconnect();
  });

  async function fixtureChapter(name: string) {
    const marker = randomUUID();
    const chapter = await fixturePrisma!.chapter.create({
      data: { id: `preview-chapter-${marker}`, name, slug: `preview-${marker}`, meetingDay: "WEDNESDAY" },
    });
    createdChapterIds.add(chapter.id);
    return chapter;
  }

  it("sends the explicit chapter and its applied layout to ppt-service", async () => {
    const chapter = await fixtureChapter("Preview fixture");
    const doc = {
      version: 1,
      size: { w: 13.333, h: 7.5, unit: "in" },
      background: { type: "color", value: "#CF202E" },
      elements: [],
      slots: [],
    };
    const layout = await fixturePrisma!.masterLayout.create({
      data: { chapterId: chapter.id, name: "Applied", document: doc },
    });
    await fixturePrisma!.chapter.update({
      where: { id: chapter.id },
      data: { activeMasterLayoutId: layout.id, activeLayoutSnapshot: doc, activeLayoutAppliedAt: new Date() },
    });
    await fixturePrisma!.slideDefinition.create({
      data: {
        chapterId: chapter.id,
        slideKey: "slide_welcome",
        label: "Welcome",
        slideType: "RULES_BASED",
        section: "Test",
        templateKey: "welcome",
        displayOrder: 0,
      },
    });

    let capturedBody: Record<string, unknown> | null = null;
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("/preview-slide")) {
        capturedBody = JSON.parse(init?.body as string);
        return new Response(new ArrayBuffer(4), { status: 200, headers: { "Content-Type": "image/png" } });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    }) as typeof fetch;

    const response = await GET(
      new NextRequest(`http://x/api/ppt/preview-slide/slide_welcome?chapterId=${chapter.id}`),
      { params: Promise.resolve({ slideKey: "slide_welcome" }) },
    );

    expect(response.status).toBe(200);
    expect(capturedBody).not.toBeNull();
    expect(capturedBody!.chapter_id).toBe(chapter.id);
    expect(capturedBody!).not.toHaveProperty("kronos_chapter_id");
    expect(capturedBody!.resolved_layouts).toEqual({
      slide_welcome: { ...doc, templateKey: "welcome" },
    });
  });

  it("sends a true blank layout for a chapter with no applied layout", async () => {
    const chapter = await fixtureChapter("Blank preview fixture");
    await fixturePrisma!.slideDefinition.create({
      data: {
        chapterId: chapter.id,
        slideKey: "slide_blank",
        label: "Blank",
        slideType: "RULES_BASED",
        section: "Test",
        templateKey: "title_only",
        displayOrder: 0,
      },
    });

    let capturedBody: Record<string, unknown> | null = null;
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("/preview-slide")) {
        capturedBody = JSON.parse(init?.body as string);
        return new Response(new ArrayBuffer(4), { status: 200, headers: { "Content-Type": "image/png" } });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    }) as typeof fetch;

    const response = await GET(
      new NextRequest(`http://x/api/ppt/preview-slide/slide_blank?chapterId=${chapter.id}`),
      { params: Promise.resolve({ slideKey: "slide_blank" }) },
    );

    expect(response.status).toBe(200);
    expect(capturedBody!.chapter_id).toBe(chapter.id);
    expect(capturedBody!.resolved_layouts).toEqual({ slide_blank: null });
  });

  it("uses this chapter's welcome name and next meeting date, never shared service data", async () => {
    const chapter = await fixtureChapter("Fixture chapter name");
    await fixturePrisma!.slideDefinition.create({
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
      if (url.includes("/preview-slide")) {
        capturedBody = JSON.parse(init?.body as string);
        return new Response(new ArrayBuffer(4), {
          status: 200,
          headers: { "Content-Type": "image/png" },
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    }) as typeof fetch;

    const response = await GET(
      new NextRequest(`http://x/api/ppt/preview-slide/slide_01_welcome?chapterId=${chapter.id}`),
      { params: Promise.resolve({ slideKey: "slide_01_welcome" }) },
    );

    expect(response.status).toBe(200);
    expect(capturedBody).not.toBeNull();
    expect((capturedBody!.data as Record<string, unknown>).chapter_name).toBe(chapter.name);
    expect((capturedBody!.data as Record<string, unknown>).date).toMatch(/^\d{1,2} - \w+ - \d{4}$/);
  });
});
