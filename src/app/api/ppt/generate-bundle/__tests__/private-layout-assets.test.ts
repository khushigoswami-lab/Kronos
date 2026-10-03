import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorizePptChapterAction: vi.fn(),
  submitPptJob: vi.fn(),
  privateCopy: vi.fn(),
  layoutFindMany: vi.fn(),
  slideFindMany: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  authorizePptChapterAction: mocks.authorizePptChapterAction,
}));
vi.mock("@/lib/ppt/jobs/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ppt/jobs/client")>()),
  submitPptJob: mocks.submitPptJob,
}));
vi.mock("@/lib/ppt/private-layout-assets", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ppt/private-layout-assets")>()),
  ensurePrivateLayoutAssetCopy: mocks.privateCopy,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    slideDefinition: { findMany: mocks.slideFindMany },
    layoutAsset: { findMany: mocks.layoutFindMany },
    chapter: { findUnique: vi.fn().mockResolvedValue(null) },
    masterLayout: { findMany: vi.fn().mockResolvedValue([]) },
    chapterTheme: { findUnique: vi.fn().mockResolvedValue(null) },
  },
}));

import { POST } from "../route";

const chapterA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const chapterB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const assetId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

function request(value: string) {
  return new NextRequest("http://localhost/api/ppt/generate-bundle", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ chapterId: chapterA, slides: { weekly: { video_path: value } }, enabled: {} }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: "admin-a", role: "CHAPTER_ADMIN", chapterId: chapterA } });
  mocks.authorizePptChapterAction.mockImplementation(async (_session, requestedChapterId) =>
    requestedChapterId === chapterA
      ? { ok: true, chapterId: chapterA, actor: { chapterId: chapterA } }
      : { ok: false, status: 403, error: "Forbidden" },
  );
  mocks.slideFindMany.mockResolvedValue([]);
  mocks.layoutFindMany.mockImplementation(async (args: { select?: Record<string, boolean> }) => {
    if (args.select?.sha256) return [{ id: assetId, chapterId: chapterA, filename: "digest.mp4", sha256: "a".repeat(64) }];
    return [{ id: assetId, chapterId: chapterA, filename: "digest.mp4", width: 1920, height: 1080 }];
  });
  mocks.privateCopy.mockResolvedValue({ destinationPath: "G:/private-layouts/a/digest.mp4" });
  mocks.submitPptJob.mockResolvedValue({
    jobId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", chapterId: chapterA, status: "QUEUED", phase: "queued", queuePosition: 1,
    slidesCount: null, slideKeys: [], filename: null, artifactSize: null, etag: null, createdAt: "2026-10-03T00:00:00.000Z",
    startedAt: null, completedAt: null, expiresAt: null, error: null, deduplicated: false,
  });
});

describe("manual bundle private layout assets", () => {
  it("materializes an owned chapter asset and sends only its private filesystem path to the renderer job", async () => {
    const response = await POST(request(`/api/chapters/${chapterA}/ppt-assets/${assetId}`));
    expect(response.status).toBe(202);
    expect(mocks.layoutFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { chapterId: chapterA, id: { in: [assetId] } },
    }));
    expect(mocks.privateCopy).toHaveBeenCalledWith(expect.objectContaining({ id: assetId, chapterId: chapterA }));
    expect(mocks.submitPptJob.mock.calls[0][0].payload.slides.weekly.video_path).toMatch(/private-layouts[\\/]aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa[\\/]digest\.mp4$/);
  });

  it("rejects a foreign private route before copying or submitting", async () => {
    const response = await POST(request(`/api/chapters/${chapterB}/ppt-assets/${assetId}`));
    expect(response.status).toBe(400);
    expect(mocks.privateCopy).not.toHaveBeenCalled();
    expect(mocks.submitPptJob).not.toHaveBeenCalled();
  });
});
