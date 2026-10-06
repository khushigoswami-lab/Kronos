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

  async function fixtureChapter(name: string, isReferenceChapter = false) {
    const marker = randomUUID();
    const chapter = await fixturePrisma!.chapter.create({
      data: {
        id: `preview-chapter-${marker}`,
        name,
        slug: `preview-${marker}`,
        meetingDay: "WEDNESDAY",
        isReferenceChapter,
      },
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

  it("keeps a flag-false chapter payload untouched when no layout source is selected", async () => {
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
    expect(capturedBody).not.toHaveProperty("chapter_id");
    expect(capturedBody).not.toHaveProperty("resolved_layouts");
    expect(capturedBody).not.toHaveProperty("linked_layout_keys");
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

  it("sends a custom designation's mapped assignee to the preview renderer", async () => {
    const chapter = await fixtureChapter("Custom designation fixture");
    const slideKey = `custom-designation-${randomUUID()}`;
    await fixturePrisma!.slideDefinition.create({
      data: {
        chapterId: chapter.id,
        slideKey,
        label: "Custom designation",
        slideType: "DESIGNATION",
        section: "Test",
        templateKey: "single_person",
        displayOrder: 0,
        isCustom: true,
        config: { title: "Custom designation" },
      },
    });
    const member = await fixturePrisma!.member.create({
      data: {
        chapterId: chapter.id,
        firstName: "Asha",
        lastName: "Shah",
        email: `custom-designation-${randomUUID()}@fixture.test`,
        company: "Fixture Co",
        category: "Accounting",
        joinDate: new Date("2026-01-01T00:00:00.000Z"),
      },
    });
    const role = await fixturePrisma!.roleDefinition.create({
      data: {
        chapterId: chapter.id,
        name: "Test role",
        slug: `test-role-${randomUUID()}`,
        maxPerSlide: 1,
        displayMode: "COMPANY_INFO",
      },
    });
    await fixturePrisma!.chapterDesignation.create({
      data: { chapterId: chapter.id, roleDefinitionId: role.id, memberId: member.id },
    });
    await fixturePrisma!.roleSlideMapping.create({
      data: { chapterId: chapter.id, roleDefinitionId: role.id, slideId: slideKey, templateKey: "single_person" },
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
      new NextRequest(`http://x/api/ppt/preview-slide/${slideKey}?chapterId=${chapter.id}`),
      { params: Promise.resolve({ slideKey }) },
    );

    expect(response.status).toBe(200);
    expect(capturedBody).not.toBeNull();
    expect((capturedBody!.data as Record<string, unknown>).name).toBe("Asha Shah");
  });

  it("resolves a designation preview from its runtime RoleSlideMapping template, not the catalog fallback", async () => {
    const chapter = await fixtureChapter("Runtime mapping fixture");
    const slideKey = "slide_70_st_report_2";
    const targetDoc = {
      version: 1,
      size: { w: 13.333, h: 7.5, unit: "in" },
      background: { type: "color", value: "#134E4A" },
      elements: [],
      slots: [],
    };
    const fallbackDoc = {
      ...targetDoc,
      background: { type: "color", value: "#7C2D12" },
    };
    const selectedSource = {
      ...targetDoc,
      background: { type: "color", value: "#0F172A" },
    };
    await fixturePrisma!.slideDefinition.create({
      data: {
        chapterId: chapter.id,
        slideKey,
        label: "Secretary Treasurer",
        slideType: "DESIGNATION",
        section: "Leadership",
        templateKey: "title_only",
        displayOrder: 0,
      },
    });
    await fixturePrisma!.masterLayout.createMany({
      data: [
        { chapterId: chapter.id, name: "Default — sponsor_card", document: targetDoc },
        { chapterId: chapter.id, name: "Default — title_only", document: fallbackDoc },
      ],
    });
    const targetLayout = await fixturePrisma!.masterLayout.create({
      data: { chapterId: chapter.id, name: "Explicit sponsor layout", document: targetDoc },
    });
    await fixturePrisma!.slideDefinition.updateMany({
      where: { chapterId: chapter.id, slideKey },
      data: { masterLayoutId: targetLayout.id, appliedLayoutSnapshot: targetDoc },
    });
    const applied = await fixturePrisma!.masterLayout.create({
      data: { chapterId: chapter.id, name: "Applied source", document: selectedSource },
    });
    await fixturePrisma!.chapter.update({
      where: { id: chapter.id },
      data: {
        activeMasterLayoutId: applied.id,
        activeLayoutSnapshot: selectedSource,
        activeLayoutAppliedAt: new Date(),
      },
    });
    const member = await fixturePrisma!.member.create({
      data: {
        chapterId: chapter.id,
        firstName: "Asha",
        lastName: "Shah",
        email: `asha-${randomUUID()}@fixture.test`,
        company: "Fixture Co",
        category: "Accounting",
        joinDate: new Date("2026-01-01T00:00:00.000Z"),
      },
    });
    const role = await fixturePrisma!.roleDefinition.create({
      data: {
        chapterId: chapter.id,
        name: "Secretary Treasurer",
        slug: `secretary-treasurer-${randomUUID()}`,
        maxPerSlide: 1,
        displayMode: "COMPANY_INFO",
      },
    });
    await fixturePrisma!.chapterDesignation.create({
      data: { chapterId: chapter.id, roleDefinitionId: role.id, memberId: member.id },
    });
    await fixturePrisma!.roleSlideMapping.create({
      data: {
        chapterId: chapter.id,
        roleDefinitionId: role.id,
        slideId: slideKey,
        templateKey: "sponsor_card",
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
      new NextRequest(`http://x/api/ppt/preview-slide/${slideKey}?chapterId=${chapter.id}`),
      { params: Promise.resolve({ slideKey }) },
    );

    expect(response.status).toBe(200);
    expect((capturedBody!.data as Record<string, unknown>)._template_key).toBe("sponsor_card");
    expect(capturedBody!.resolved_layouts).toEqual({
      [slideKey]: { ...targetDoc, templateKey: "sponsor_card" },
    });
    expect(capturedBody!.linked_layout_keys).toEqual([slideKey]);
  });

  it("keeps a reference preview baked until a layout is explicitly linked, then returns to baked output", async () => {
    const chapter = await fixtureChapter("Canonical reference fixture", true);
    const slideKey = "slide_reference_transition";
    const linkedDoc = {
      version: 1,
      size: { w: 13.333, h: 7.5, unit: "in" },
      background: { type: "color", value: "#1D4ED8" },
      elements: [],
      slots: [],
    };
    const implicitDoc = {
      ...linkedDoc,
      background: { type: "color", value: "#991B1B" },
    };
    const linkedLayout = await fixturePrisma!.masterLayout.create({
      data: { chapterId: chapter.id, name: "Linked", document: linkedDoc },
    });
    await fixturePrisma!.masterLayout.create({
      data: { chapterId: chapter.id, name: "Default — title_only", document: implicitDoc },
    });
    const slide = await fixturePrisma!.slideDefinition.create({
      data: {
        chapterId: chapter.id,
        slideKey,
        label: "Reference transition",
        slideType: "RULES_BASED",
        section: "Test",
        templateKey: "title_only",
        displayOrder: 0,
      },
    });

    const capturedBodies: Record<string, unknown>[] = [];
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("/preview-slide")) {
        capturedBodies.push(JSON.parse(init?.body as string));
        return new Response(new ArrayBuffer(4), { status: 200, headers: { "Content-Type": "image/png" } });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    }) as typeof fetch;
    const preview = () => GET(
      new NextRequest(`http://x/api/ppt/preview-slide/${slideKey}?chapterId=${chapter.id}`),
      { params: Promise.resolve({ slideKey }) },
    );

    expect((await preview()).status).toBe(200);
    await fixturePrisma!.slideDefinition.update({
      where: { id: slide.id },
      data: { masterLayoutId: linkedLayout.id },
    });
    expect((await preview()).status).toBe(200);
    await fixturePrisma!.slideDefinition.update({
      where: { id: slide.id },
      data: { masterLayoutId: null },
    });
    expect((await preview()).status).toBe(200);

    const [before, selected, after] = capturedBodies;
    expect(before).not.toHaveProperty("chapter_id");
    expect(before).not.toHaveProperty("resolved_layouts");
    expect(selected).toMatchObject({
      chapter_id: chapter.id,
      linked_layout_keys: [slideKey],
      resolved_layouts: { [slideKey]: { ...linkedDoc, templateKey: "title_only" } },
    });
    expect(after).not.toHaveProperty("chapter_id");
    expect(after).not.toHaveProperty("resolved_layouts");
  });

  it("keeps a flag-false CUSTOM preview untouched until an explicit layout link is selected, then restores it", async () => {
    const chapter = await fixtureChapter("Flag false transition", false);
    const slideKey = "slide_custom_transition";
    const linkedDoc = {
      version: 1,
      size: { w: 13.333, h: 7.5, unit: "in" },
      background: { type: "color", value: "#0E7490" },
      elements: [],
      slots: [],
    };
    const linkedLayout = await fixturePrisma!.masterLayout.create({
      data: { chapterId: chapter.id, name: "Linked", document: linkedDoc },
    });
    const slide = await fixturePrisma!.slideDefinition.create({
      data: {
        chapterId: chapter.id,
        slideKey,
        label: "Custom transition",
        slideType: "RULES_BASED",
        section: "Test",
        templateKey: "title_only",
        displayOrder: 0,
      },
    });

    const capturedBodies: Record<string, unknown>[] = [];
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("/preview-slide")) {
        capturedBodies.push(JSON.parse(init?.body as string));
        return new Response(new ArrayBuffer(4), { status: 200, headers: { "Content-Type": "image/png" } });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    }) as typeof fetch;
    const preview = () => GET(
      new NextRequest(`http://x/api/ppt/preview-slide/${slideKey}?chapterId=${chapter.id}`),
      { params: Promise.resolve({ slideKey }) },
    );

    expect((await preview()).status).toBe(200);
    await fixturePrisma!.slideDefinition.update({
      where: { id: slide.id },
      data: { masterLayoutId: linkedLayout.id },
    });
    expect((await preview()).status).toBe(200);
    await fixturePrisma!.slideDefinition.update({
      where: { id: slide.id },
      data: { masterLayoutId: null },
    });
    expect((await preview()).status).toBe(200);

    const [before, selected, after] = capturedBodies;
    expect(before).not.toHaveProperty("chapter_id");
    expect(before).not.toHaveProperty("resolved_layouts");
    expect(selected).toMatchObject({
      chapter_id: chapter.id,
      linked_layout_keys: [slideKey],
      resolved_layouts: { [slideKey]: { ...linkedDoc, templateKey: "title_only" } },
    });
    expect(after).not.toHaveProperty("chapter_id");
    expect(after).not.toHaveProperty("resolved_layouts");
  });
});
