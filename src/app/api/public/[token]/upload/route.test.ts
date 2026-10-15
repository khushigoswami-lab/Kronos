import { publicPinTestRequest, withTestPublicPin } from "@/test/public-pin-fixture";
// P08: the public upload response must retain the immutable source URL while
// a separate optimization is merely queued.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "crypto";
import path from "path";
import { mkdir, realpath, rm, writeFile } from "node:fs/promises";
import type { NextRequest } from "next/server";

const { uploadRoot } = vi.hoisted(() => {
  const root = `${process.env.TEMP ?? "C:\\Temp"}\\bni-profile-upload-route-${process.pid}-${Date.now()}`;
  process.env.UPLOAD_DIR = root;
  return { uploadRoot: root };
});

vi.mock("@/lib/public-token", () => ({
  resolveChapterByToken: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: { member: { findFirst: vi.fn() } },
}));
vi.mock("@/lib/upload", () => ({
  saveFile: vi.fn(),
  validateFile: vi.fn(),
}));
vi.mock("@/lib/profile-access", () => ({ requireProfileAccess: vi.fn() }));

import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { saveFile, validateFile } from "@/lib/upload";
import { requireProfileAccess } from "@/lib/profile-access";
import { POST } from "./route";

const TOKEN = "chapter-token";
const MEMBER_ID = "member-1";
const SOURCE_BYTES = Buffer.from([1, 2, 3, 4]);
const sha = (value: Uint8Array) => createHash("sha256").update(value).digest("hex");
let sourcePath = "";

const AuthorizedNextRequest = publicPinTestRequest("chapter-1");

function uploadRequest(): NextRequest {
  const form = new FormData();
  form.set("file", new File([new Uint8Array([1, 2, 3, 4])], "source.mp4", { type: "video/mp4" }));
  form.set("memberId", MEMBER_ID);
  form.set("category", "video");
  return new AuthorizedNextRequest(`http://localhost/api/public/${TOKEN}/upload`, { method: "POST", body: form });
}

describe("POST /api/public/:token/upload", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    vi.mocked(requireProfileAccess).mockResolvedValue({ ok: true, required: false } as never);
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin({ id: "chapter-1" } as never));
    vi.mocked(prisma.member.findFirst).mockResolvedValue({ id: MEMBER_ID } as never);
    vi.mocked(validateFile).mockReturnValue(null);
    vi.mocked(saveFile).mockResolvedValue("/uploads/chapter-1/member-1/video-v1.mp4");
    sourcePath = path.join(uploadRoot, "chapter-1", "member-1", "video-v1.mp4");
    await mkdir(path.dirname(sourcePath), { recursive: true });
    await writeFile(sourcePath, SOURCE_BYTES);
    sourcePath = await realpath(sourcePath);
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        jobId: "00000000-0000-4000-8000-000000000001",
        status: "QUEUED",
        source_path: sourcePath,
        source_size: SOURCE_BYTES.length,
        source_sha256: sha(SOURCE_BYTES),
        derived_path: "/app/data/transcodes/source/job/derivative.mp4",
        derived_size: null,
        derived_sha256: null,
      }), { status: 202, headers: { "content-type": "application/json" } })));
  });

  afterEach(async () => {
    await rm(uploadRoot, { recursive: true, force: true });
  });

  it("returns the immutable source with a source-bound queued receipt", async () => {
    const response = await POST(uploadRequest(), {
      params: Promise.resolve({ token: TOKEN }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      url: "/uploads/chapter-1/member-1/video-v1.mp4",
      sourceUrl: "/uploads/chapter-1/member-1/video-v1.mp4",
      size: 4,
      originalSize: 4,
      transcoded: false,
      transcodeStatus: "QUEUED",
      transcodeReceipt: expect.objectContaining({
        status: "QUEUED",
        source_path: sourcePath,
        source_sha256: sha(SOURCE_BYTES),
      }),
    });
  });

  it("does not save a file if an ON-policy access check denies the request", async () => {
    vi.mocked(requireProfileAccess).mockResolvedValue({
      ok: false, response: Response.json({ error: "Profile verification is required" }, { status: 401 }),
    } as never);

    const response = await POST(uploadRequest(), { params: Promise.resolve({ token: TOKEN }) });

    expect(response.status).toBe(401);
    expect(saveFile).not.toHaveBeenCalled();
  });

  it("keeps the source fallback when the start receipt does not bind to this version", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        jobId: "00000000-0000-4000-8000-000000000002", status: "QUEUED",
        source_path: "C:\\wrong-source.mp4", source_size: SOURCE_BYTES.length, source_sha256: sha(SOURCE_BYTES),
        derived_path: "/app/data/transcodes/source/job/derivative.mp4", derived_size: null, derived_sha256: null,
      }), { status: 202 })));

    const response = await POST(uploadRequest(), { params: Promise.resolve({ token: TOKEN }) });
    expect(await response.json()).toMatchObject({
      url: "/uploads/chapter-1/member-1/video-v1.mp4",
      sourceUrl: "/uploads/chapter-1/member-1/video-v1.mp4",
      transcoded: false,
      transcodeStatus: "FAILED_SOURCE_FALLBACK",
    });
  });

  it("retains a verified queued job when the supported source hash takes longer than two seconds", async () => {
    vi.stubGlobal("fetch", vi.fn((_url: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((resolve, reject) => {
      const timer = setTimeout(() => resolve(new Response(JSON.stringify({
        jobId: "00000000-0000-4000-8000-000000000003",
        status: "QUEUED",
        source_path: sourcePath,
        source_size: SOURCE_BYTES.length,
        source_sha256: sha(SOURCE_BYTES),
        derived_path: "/app/data/transcodes/source/job/derivative.mp4",
        derived_size: null,
        derived_sha256: null,
      }), { status: 202, headers: { "content-type": "application/json" } })), 4_000);
      init?.signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(Object.assign(new Error("request aborted"), { name: "AbortError" }));
      }, { once: true });
    })));

    const response = await POST(uploadRequest(), { params: Promise.resolve({ token: TOKEN }) });

    expect(await response.json()).toMatchObject({
      transcodeStatus: "QUEUED",
      transcodeReceipt: { jobId: "00000000-0000-4000-8000-000000000003" },
    });
  }, 10_000);
});
