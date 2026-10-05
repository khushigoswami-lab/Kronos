import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  prisma: {
    chapter: { findFirst: vi.fn(), findUnique: vi.fn() },
    slideDefinition: { findMany: vi.fn() },
  },
  prepareExternalPptxPayload: vi.fn(),
  resolveAssetPathsDeep: vi.fn(),
  collectExternalAttachments: vi.fn(),
  submitPptJob: vi.fn(),
  authorizePptChapterAction: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  authorizePptChapterAction: mocks.authorizePptChapterAction,
}));
vi.mock("@/lib/prisma", async () => {
  const { fakeThemeDb } = await import("@/lib/ppt/__tests__/fake-theme-db");
  const delegates = fakeThemeDb.client as Record<string, unknown>;
  return {
    prisma: {
      ...mocks.prisma,
      chapterTheme: delegates.chapterTheme,
      chapterThemePreset: delegates.chapterThemePreset,
      layoutAsset: delegates.layoutAsset,
      masterLayout: delegates.masterLayout,
    },
  };
});
vi.mock("@/lib/ppt/bundle", () => ({
  prepareExternalPptxPayload: mocks.prepareExternalPptxPayload,
  resolveAssetPathsDeep: mocks.resolveAssetPathsDeep,
  collectExternalAttachments: mocks.collectExternalAttachments,
}));
vi.mock("@/lib/ppt/jobs/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ppt/jobs/client")>()),
  submitPptJob: mocks.submitPptJob,
}));

import { POST } from "../route";
import { fakeThemeDb } from "@/lib/ppt/__tests__/fake-theme-db";

function manualRequest() {
  return new NextRequest("http://localhost/api/ppt/generate-bundle", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ slides: {}, enabled: {}, chapterId: CHAPTER_ID }),
  });
}

const submittedPayload = () => mocks.submitPptJob.mock.calls[0][0].payload as Record<string, unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  fakeThemeDb.reset();
  mocks.auth.mockResolvedValue({ user: { id: "admin-1", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID, email: "a@example.test" }, expires: "2026-08-27T00:00:00.000Z" });
  mocks.authorizePptChapterAction.mockResolvedValue({ ok: true, chapterId: CHAPTER_ID });
  mocks.prisma.chapter.findUnique.mockResolvedValue({
    name: "Fixture chapter",
    pptLayoutOption: "CUSTOM",
    activeLayoutSnapshot: null,
    activeMasterLayoutId: null,
    isReferenceChapter: false,
  });
  mocks.prisma.slideDefinition.findMany.mockResolvedValue([]);
  mocks.prepareExternalPptxPayload.mockReturnValue({});
  mocks.resolveAssetPathsDeep.mockImplementation((value) => value);
  mocks.collectExternalAttachments.mockResolvedValue([]);
  mocks.submitPptJob.mockResolvedValue({
    jobId: "11111111-1111-4111-8111-111111111111",
    chapterId: CHAPTER_ID,
    status: "QUEUED",
    phase: "queued",
    queuePosition: 1,
    slidesCount: null,
    slideKeys: [],
    filename: null,
    artifactSize: null,
    etag: null,
    createdAt: "2026-08-26T08:30:00.000Z",
    startedAt: null,
    completedAt: null,
    expiresAt: null,
    error: null,
    deduplicated: false,
  });
});

describe("POST /api/ppt/generate-bundle chapter theme", () => {
  it("sends the minimal LEGACY chapter_theme (and nothing else new) when the chapter has no theme", async () => {
    const response = await POST(manualRequest());

    expect(response.status).toBe(202);
    const payload = submittedPayload();
    expect(payload.chapter_theme).toEqual({ id: "none", name: "No theme", chromeMode: "LEGACY" });
    expect(payload).not.toHaveProperty("asset_lookup");
  });

  it("sends the active BASE_LAYOUT theme with its assets resolvable", async () => {
    fakeThemeDb.addAsset("bg-lt20", CHAPTER_ID);
    fakeThemeDb.addPreset({ chapterId: CHAPTER_ID, name: "LT20", isActive: true });
    fakeThemeDb.theme = {
      id: "t",
      chapterId: CHAPTER_ID,
      bgEnabled: true,
      bgAssetId: "bg-lt20",
      headerEnabled: true,
      footerEnabled: true,
      colorPrimary: "#3B48AE",
      settings: { chromeMode: "BASE_LAYOUT", fontFamily: "Arial" },
    };

    const response = await POST(manualRequest());

    expect(response.status).toBe(202);
    const payload = submittedPayload();
    expect(payload.chapter_theme).toMatchObject({
      name: "LT20",
      chromeMode: "BASE_LAYOUT",
      background: { assetId: "bg-lt20", fit: "stretch" },
      fontFamily: "Arial",
    });
    expect((payload.asset_lookup as Record<string, string>)["bg-lt20"]).toMatch(/bg-lt20\.png$/);
  });
});
