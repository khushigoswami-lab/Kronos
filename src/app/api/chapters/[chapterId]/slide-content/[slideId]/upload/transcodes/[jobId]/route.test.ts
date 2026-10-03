import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { mkdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/chapter-api-access", () => ({ userMayAccessChapterRoute: vi.fn() }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { slideDefinition: { findFirst: vi.fn() } } }));

import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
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
    vi.mocked(auth).mockResolvedValue({ user: { id: "admin-user", role: "SUPER_ADMIN", planKeys: ["ppt"] } } as never);
    vi.mocked(authorizeChapterAction).mockResolvedValue({ ok: true, actor: {} } as never);
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValue({ id: SLIDE } as never);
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

  it("rejects an LT receipt request for a foreign chapter before source resolution", async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { id: "lt-user", role: "LT_MEMBER", chapterId: CHAPTER, planKeys: ["ppt"] },
    } as never);
    vi.mocked(authorizeChapterAction).mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    } as never);
    vi.stubGlobal("fetch", vi.fn());

    const response = await GET(request(), {
      params: Promise.resolve({ chapterId: "foreign-chapter", slideId: SLIDE, jobId: JOB }),
    }) as Response;

    expect(response.status).toBe(403);
    expect(authorizeChapterAction).toHaveBeenCalledWith(expect.anything(), "foreign-chapter", "ppt.edit");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects a receipt request whose slide is absent from the authorized chapter", async () => {
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValue(null as never);
    vi.stubGlobal("fetch", vi.fn());

    const response = await GET(request(), {
      params: Promise.resolve({ chapterId: CHAPTER, slideId: "foreign-slide", jobId: JOB }),
    }) as Response;

    expect(response.status).toBe(404);
    expect(prisma.slideDefinition.findFirst).toHaveBeenCalledWith({
      where: { id: "foreign-slide", chapterId: CHAPTER },
      select: { id: true },
    });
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
