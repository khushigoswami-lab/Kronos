// P08: the public upload response must retain the immutable source URL while
// a separate optimization is merely queued.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "crypto";
import path from "path";
import { mkdir, rm, writeFile } from "node:fs/promises";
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

import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { saveFile, validateFile } from "@/lib/upload";
import { POST } from "./route";

const TOKEN = "chapter-token";
const MEMBER_ID = "member-1";
const SOURCE_BYTES = Buffer.from([1, 2, 3, 4]);
const DERIVED_BYTES = Buffer.from([9, 8]);
const sha = (value: Uint8Array) => createHash("sha256").update(value).digest("hex");
let sourcePath = "";
let derivedPath = "";

function uploadRequest(): NextRequest {
  const form = new FormData();
  form.set("file", new File([new Uint8Array([1, 2, 3, 4])], "source.mp4", { type: "video/mp4" }));
  form.set("memberId", MEMBER_ID);
  form.set("category", "video");
  return { formData: vi.fn().mockResolvedValue(form) } as unknown as NextRequest;
}

describe("POST /api/public/:token/upload", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    vi.mocked(resolveChapterByToken).mockResolvedValue({ id: "chapter-1" } as never);
    vi.mocked(prisma.member.findFirst).mockResolvedValue({ id: MEMBER_ID } as never);
    vi.mocked(validateFile).mockReturnValue(null);
    vi.mocked(saveFile).mockResolvedValue("/uploads/chapter-1/member-1/video-v1.mp4");
    sourcePath = path.join(uploadRoot, "chapter-1", "member-1", "video-v1.mp4");
    derivedPath = path.join(uploadRoot, "chapter-1", "member-1", "video-v1.derived-0001.mp4");
    await mkdir(path.dirname(sourcePath), { recursive: true });
    await writeFile(sourcePath, SOURCE_BYTES);
    await writeFile(derivedPath, DERIVED_BYTES);
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        jobId: "00000000-0000-4000-8000-000000000001",
        status: "QUEUED",
        source_path: sourcePath,
        source_size: SOURCE_BYTES.length,
        source_sha256: sha(SOURCE_BYTES),
        derived_path: "",
        derived_size: null,
        derived_sha256: null,
      }), { status: 202, headers: { "content-type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        jobId: "00000000-0000-4000-8000-000000000001",
        status: "READY",
        source_path: sourcePath,
        source_size: SOURCE_BYTES.length,
        source_sha256: sha(SOURCE_BYTES),
        derived_path: derivedPath,
        derived_size: DERIVED_BYTES.length,
        derived_sha256: sha(DERIVED_BYTES),
      }), { status: 200, headers: { "content-type": "application/json" } })));
  });

  afterEach(async () => {
    await rm(uploadRoot, { recursive: true, force: true });
  });

  it("uses only a receipt-verified derived URL and retains the source URL", async () => {
    const response = await POST(uploadRequest(), {
      params: Promise.resolve({ token: TOKEN }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      url: expect.stringContaining(".derived-"),
      sourceUrl: "/uploads/chapter-1/member-1/video-v1.mp4",
      size: 2,
      originalSize: 4,
      transcoded: true,
      transcodeStatus: "READY",
      transcodeReceipt: expect.objectContaining({ status: "READY", derived_sha256: sha(DERIVED_BYTES) }),
    });
  });

  it("keeps the source fallback when a ready receipt points at the source itself", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        jobId: "00000000-0000-4000-8000-000000000002", status: "QUEUED",
        source_path: sourcePath, source_size: SOURCE_BYTES.length, source_sha256: sha(SOURCE_BYTES),
        derived_path: derivedPath, derived_size: null, derived_sha256: null,
      }), { status: 202 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        jobId: "00000000-0000-4000-8000-000000000002", status: "READY",
        source_path: sourcePath, source_size: SOURCE_BYTES.length, source_sha256: sha(SOURCE_BYTES),
        derived_path: sourcePath, derived_size: SOURCE_BYTES.length, derived_sha256: sha(SOURCE_BYTES),
      }), { status: 200 })));

    const response = await POST(uploadRequest(), { params: Promise.resolve({ token: TOKEN }) });
    expect(await response.json()).toMatchObject({
      url: "/uploads/chapter-1/member-1/video-v1.mp4",
      sourceUrl: "/uploads/chapter-1/member-1/video-v1.mp4",
      transcoded: false,
      transcodeStatus: "FAILED_SOURCE_FALLBACK",
    });
  });
});
