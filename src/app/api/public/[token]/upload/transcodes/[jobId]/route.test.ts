import { publicPinTestRequest, withTestPublicPin } from "@/test/public-pin-fixture";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { mkdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest } from "next/server";

const { uploadRoot } = vi.hoisted(() => {
  const root = `${process.env.TEMP ?? "C:\\Temp"}\\bni-profile-transcode-status-${process.pid}-${Date.now()}`;
  process.env.UPLOAD_DIR = root;
  return { uploadRoot: root };
});

vi.mock("@/lib/public-token", () => ({ resolveChapterByToken: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { member: { findFirst: vi.fn() } } }));
vi.mock("@/lib/profile-access", () => ({ requireProfileAccess: vi.fn() }));

import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { requireProfileAccess } from "@/lib/profile-access";
import { GET } from "./route";

const TOKEN = "token";
const CHAPTER_ID = "chapter-1";
const MEMBER_ID = "member-1";
const JOB_ID = "00000000-0000-4000-8000-000000000001";
const SOURCE_URL = `/uploads/${CHAPTER_ID}/${MEMBER_ID}/video-v1.mp4`;
const SOURCE_BYTES = Buffer.from("immutable-version-one");
let sourcePath = "";

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

const AuthorizedNextRequest = publicPinTestRequest(CHAPTER_ID);

function request(sourceUrl = SOURCE_URL): NextRequest {
  return new AuthorizedNextRequest(
    `http://localhost/api/public/${TOKEN}/upload/transcodes/${JOB_ID}?memberId=${MEMBER_ID}&sourceUrl=${encodeURIComponent(sourceUrl)}`,
  );
}

function receipt(status: "READY" | "QUEUED" | "RETRYABLE" = "READY") {
  return {
    jobId: JOB_ID,
    status,
    source_path: sourcePath,
    source_size: SOURCE_BYTES.length,
    source_sha256: sha256(SOURCE_BYTES),
    derived_path: "/app/data/transcodes/source/job/derivative.mp4",
    derived_size: status === "READY" ? 4 : null,
    derived_sha256: status === "READY" ? "derived-sha" : null,
  };
}

describe("GET public video transcode status", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    vi.mocked(requireProfileAccess).mockResolvedValue({ ok: true, required: false } as never);
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin({ id: CHAPTER_ID } as never));
    vi.mocked(prisma.member.findFirst).mockResolvedValue({ id: MEMBER_ID } as never);
    sourcePath = path.join(uploadRoot, CHAPTER_ID, MEMBER_ID, "video-v1.mp4");
    await mkdir(path.dirname(sourcePath), { recursive: true });
    await writeFile(sourcePath, SOURCE_BYTES);
    sourcePath = await realpath(sourcePath);
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await rm(uploadRoot, { recursive: true, force: true });
  });

  it("returns a virtual derivative URL only for the authenticated member's exact source version", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify(receipt()), { status: 200, headers: { "content-type": "application/json" } }),
    ));

    const response = await GET(request(), { params: Promise.resolve({ token: TOKEN, jobId: JOB_ID }) }) as Response;

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      jobId: JOB_ID,
      status: "READY",
      sourceUrl: SOURCE_URL,
      retryable: false,
      derivedUrl: expect.stringContaining(`/api/public/${TOKEN}/upload/transcodes/${JOB_ID}/file?`),
    });
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      expect.stringContaining(`/transcode-video/${JOB_ID}?path=`),
      expect.objectContaining({ cache: "no-store" }),
    );
  });

  it("does not look up a receipt when an ON-policy access check denies the request", async () => {
    vi.mocked(requireProfileAccess).mockResolvedValue({
      ok: false, response: Response.json({ error: "Profile verification is required" }, { status: 401 }),
    } as never);
    vi.stubGlobal("fetch", vi.fn());

    const response = await GET(request(), { params: Promise.resolve({ token: TOKEN, jobId: JOB_ID }) }) as Response;

    expect(response.status).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not expose a predictable job receipt for another member's source path", async () => {
    vi.stubGlobal("fetch", vi.fn());

    const response = await GET(
      request(`/uploads/${CHAPTER_ID}/member-2/video-v1.mp4`),
      { params: Promise.resolve({ token: TOKEN, jobId: JOB_ID }) },
    ) as Response;

    expect(response.status).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ["member", path.join(uploadRoot, CHAPTER_ID, "member-2", "foreign.mp4")],
    ["chapter", path.join(uploadRoot, "chapter-2", MEMBER_ID, "foreign.mp4")],
  ])("rejects an in-root foreign-%s symlink hidden under the owned member directory", async (_scope, foreignPath) => {
    const symlinkPath = path.join(uploadRoot, CHAPTER_ID, MEMBER_ID, `foreign-${_scope}.mp4`);
    await mkdir(path.dirname(foreignPath), { recursive: true });
    await writeFile(foreignPath, Buffer.from(`foreign-${_scope}`));
    await symlink(foreignPath, symlinkPath, "file");
    vi.stubGlobal("fetch", vi.fn());

    const response = await GET(
      request(`/uploads/${CHAPTER_ID}/${MEMBER_ID}/foreign-${_scope}.mp4`),
      { params: Promise.resolve({ token: TOKEN, jobId: JOB_ID }) },
    ) as Response;

    expect(response.status).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects a receipt that no longer matches the current source bytes", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ...receipt(), source_sha256: "old-source-sha" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    ));

    const response = await GET(request(), { params: Promise.resolve({ token: TOKEN, jobId: JOB_ID }) }) as Response;

    expect(response.status).toBe(409);
  });

  it("requeues a recovered receipt only when the same job remains source-bound", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(receipt("RETRYABLE")), {
        status: 200,
        headers: { "content-type": "application/json" },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify(receipt("QUEUED")), {
        status: 202,
        headers: { "content-type": "application/json" },
      })));

    const response = await GET(request(), { params: Promise.resolve({ token: TOKEN, jobId: JOB_ID }) }) as Response;

    expect(await response.json()).toMatchObject({ jobId: JOB_ID, status: "QUEUED", retryable: false });
    expect(vi.mocked(fetch)).toHaveBeenLastCalledWith(
      expect.stringContaining("/transcode-video"),
      expect.objectContaining({ method: "POST", cache: "no-store" }),
    );
  });
});
