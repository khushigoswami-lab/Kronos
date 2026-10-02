import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { mkdir, realpath, rm, writeFile } from "node:fs/promises";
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

function request(): NextRequest {
  return new NextRequest(
    `http://localhost/api/chapters/${CHAPTER}/slide-content/${SLIDE}/upload/transcodes/${JOB}?sourceUrl=${encodeURIComponent(SOURCE_URL)}`,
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
});
