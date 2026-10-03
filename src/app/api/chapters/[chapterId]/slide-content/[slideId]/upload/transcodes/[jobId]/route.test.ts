import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { mkdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/chapter-api-access", () => ({ userMayAccessChapterRoute: vi.fn() }));

import { auth } from "@/lib/auth";
import { GET } from "./route";

const CHAPTER = "p08-test-chapter";
const SLIDE = "p08-test-slide";
const JOB = "00000000-0000-4000-8000-000000000003";
const SOURCE_URL = `/uploads/slide-content/${CHAPTER}/${SLIDE}/video-v1.mp4`;
const SOURCE_BYTES = Buffer.from("immutable-slide-video");
let sourcePath = "";

const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

function request(sourceUrl = SOURCE_URL): NextRequest {
  return new NextRequest(
    `http://localhost/api/chapters/${CHAPTER}/slide-content/${SLIDE}/upload/transcodes/${JOB}?sourceUrl=${encodeURIComponent(sourceUrl)}`,
  );
}

describe("GET private slide transcode status", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN", planKeys: ["ppt"] } } as never);
    sourcePath = path.join(process.cwd(), "public", "uploads", "slide-content", CHAPTER, SLIDE, "video-v1.mp4");
    await mkdir(path.dirname(sourcePath), { recursive: true });
    await writeFile(sourcePath, SOURCE_BYTES);
    sourcePath = await realpath(sourcePath);
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await rm(path.join(process.cwd(), "public", "uploads", "slide-content", CHAPTER), { recursive: true, force: true });
  });

  it("returns a preview URL only after session, chapter/slide ownership, and exact source binding", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      jobId: JOB,
      status: "READY",
      source_path: sourcePath,
      source_size: SOURCE_BYTES.length,
      source_sha256: sha(SOURCE_BYTES),
      derived_path: "/app/data/transcodes/source/job/derivative.mp4",
      derived_size: 4,
      derived_sha256: "derived-sha",
    }), { status: 200, headers: { "content-type": "application/json" } })));

    const response = await GET(request(), {
      params: Promise.resolve({ chapterId: CHAPTER, slideId: SLIDE, jobId: JOB }),
    }) as Response;

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      jobId: JOB,
      status: "READY",
      sourceFileUrl: SOURCE_URL,
      previewUrl: expect.stringContaining(`/transcodes/${JOB}/file?`),
    });
  });

  it("does not disclose a receipt before private session authorization", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    vi.stubGlobal("fetch", vi.fn());

    const response = await GET(request(), {
      params: Promise.resolve({ chapterId: CHAPTER, slideId: SLIDE, jobId: JOB }),
    }) as Response;

    expect(response.status).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ["slide", path.join(process.cwd(), "public", "uploads", "slide-content", CHAPTER, "other-slide", "foreign.mp4")],
    ["chapter", path.join(process.cwd(), "public", "uploads", "slide-content", "other-chapter", SLIDE, "foreign.mp4")],
  ])("rejects an in-root foreign-%s symlink hidden under the owned slide directory", async (_scope, foreignPath) => {
    const symlinkName = `foreign-${_scope}.mp4`;
    const symlinkPath = path.join(path.dirname(sourcePath), symlinkName);
    await mkdir(path.dirname(foreignPath), { recursive: true });
    await writeFile(foreignPath, Buffer.from(`foreign-${_scope}`));
    await symlink(foreignPath, symlinkPath, "file");
    vi.stubGlobal("fetch", vi.fn());

    const response = await GET(
      request(`/uploads/slide-content/${CHAPTER}/${SLIDE}/${symlinkName}`),
      { params: Promise.resolve({ chapterId: CHAPTER, slideId: SLIDE, jobId: JOB }) },
    ) as Response;

    expect(response.status).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
  });
});
