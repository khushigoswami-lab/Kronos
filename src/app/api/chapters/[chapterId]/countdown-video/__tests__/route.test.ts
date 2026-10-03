import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorizeChapterAction: vi.fn(),
  assetFindFirst: vi.fn(),
  assetFindUnique: vi.fn(),
  assetCreate: vi.fn(),
  ensurePrivateLayoutAssetCopy: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mocks.authorizeChapterAction }));
vi.mock("@/lib/prisma", () => ({ prisma: { layoutAsset: {
  findFirst: mocks.assetFindFirst,
  findUnique: mocks.assetFindUnique,
  create: mocks.assetCreate,
} } }));
vi.mock("@/lib/ppt/private-layout-assets", () => ({
  ensurePrivateLayoutAssetCopy: mocks.ensurePrivateLayoutAssetCopy,
  privateLayoutAssetRoot: (_paths: unknown, chapterId: string) => path.join(process.env.J_COUNTDOWN_TEST_ROOT!, chapterId),
  privateLayoutAssetUrl: (chapterId: string, assetId: string) => `/api/chapters/${chapterId}/ppt-assets/${assetId}`,
  resolvePrivateLayoutAssetPath: (_paths: unknown, chapterId: string, filename: string) => path.join(process.env.J_COUNTDOWN_TEST_ROOT!, chapterId, filename),
}));

import { POST } from "../route";

const chapterA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const chapterB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const sourceAssetId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const generatedAssetId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
let temporaryRoot = "";

function request(body: unknown) {
  return new NextRequest(`http://localhost/api/chapters/${chapterA}/countdown-video`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
}
function params(chapterId = chapterA) { return { params: Promise.resolve({ chapterId }) }; }
function validInput() {
  return { assetId: sourceAssetId, duration: 30, timerStyle: "countdown", timerPosition: "bottom-right", timerSize: "large", timerBar: true, timerShape: "rectangle" };
}

beforeEach(async () => {
  vi.clearAllMocks();
  temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "bni-countdown-private-"));
  process.env.J_COUNTDOWN_TEST_ROOT = temporaryRoot;
  mocks.auth.mockResolvedValue({ user: { id: "admin-a" } });
  mocks.authorizeChapterAction.mockResolvedValue({ ok: true, actor: { userId: "admin-a", chapterId: chapterA } });
  mocks.assetFindFirst.mockResolvedValue({
    id: sourceAssetId, chapterId: chapterA, filename: "source.mp4", originalName: "source.mp4",
    mimeType: "video/mp4", sha256: "a".repeat(64),
  });
  mocks.ensurePrivateLayoutAssetCopy.mockResolvedValue({ destinationPath: path.join(process.cwd(), "package.json") });
  mocks.assetFindUnique.mockResolvedValue(null);
  mocks.assetCreate.mockResolvedValue({ id: generatedAssetId, chapterId: chapterA, filename: "out.mp4" });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url.endsWith("/countdown-video")) return new Response(JSON.stringify({ filename: "countdown_1234abcd.mp4" }), { status: 200 });
    if (url.endsWith("/static/uploads/countdown_1234abcd.mp4")) return new Response(Buffer.from("rendered mp4"), { status: 200 });
    throw new Error(`unexpected fetch ${url}`);
  }));
});

afterEach(async () => {
  await rm(temporaryRoot, { recursive: true, force: true });
  delete process.env.J_COUNTDOWN_TEST_ROOT;
  vi.unstubAllGlobals();
});

describe("chapter countdown video", () => {
  it("accepts only a chapter-owned source, persists renderer bytes privately, and returns a private URL", async () => {
    const response = await POST(request(validInput()), params());
    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual(expect.objectContaining({
      asset: expect.objectContaining({ id: generatedAssetId, url: `/api/chapters/${chapterA}/ppt-assets/${generatedAssetId}` }),
    }));
    expect(mocks.assetFindFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: sourceAssetId, chapterId: chapterA } }));
    expect(mocks.assetCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ chapterId: chapterA, mimeType: "video/mp4", createdBy: "admin-a" }) }));
    expect(existsSync(path.join(temporaryRoot, chapterA))).toBe(true);
    expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual([
      expect.stringMatching(/\/countdown-video$/),
      expect.stringMatching(/\/static\/uploads\/countdown_1234abcd\.mp4$/),
    ]);
  });

  it("rejects invalid duration and options before any source or renderer access", async () => {
    const response = await POST(request({ assetId: sourceAssetId, duration: 121, timerStyle: "shell" }), params());
    expect(response.status).toBe(400);
    expect(mocks.assetFindFirst).not.toHaveBeenCalled();
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it("denies a foreign chapter before source lookup or renderer work", async () => {
    mocks.authorizeChapterAction.mockResolvedValue({ ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) });
    const response = await POST(request(validInput()), params(chapterB));
    expect(response.status).toBe(403);
    expect(mocks.assetFindFirst).not.toHaveBeenCalled();
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it("does not persist an untrusted renderer filename", async () => {
    vi.mocked(fetch).mockImplementationOnce(async () => new Response(JSON.stringify({ filename: "../outside.mp4" }), { status: 200 }));
    const response = await POST(request(validInput()), params());
    expect(response.status).toBe(502);
    expect(existsSync(path.join(temporaryRoot, chapterA))).toBe(false);
    expect(mocks.assetCreate).not.toHaveBeenCalled();
  });
});
