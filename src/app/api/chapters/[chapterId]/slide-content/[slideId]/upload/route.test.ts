import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse, type NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { rm } from "node:fs/promises";
import path from "node:path";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/chapter-api-access", () => ({ userMayAccessChapterRoute: vi.fn() }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { slideDefinition: { findFirst: vi.fn() } } }));

import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { POST } from "./route";

const CHAPTER = "owned-chapter";
const FOREIGN_CHAPTER = "foreign-chapter";
const SLIDE = "owned-slide";
const VIDEO_BYTES = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(248)]);

function request(formData = vi.fn()): NextRequest {
  return { formData } as unknown as NextRequest;
}

function videoRequest(): NextRequest {
  const form = new FormData();
  form.set("file", new File([VIDEO_BYTES], "meeting.mp4", { type: "video/mp4" }));
  return request(vi.fn().mockResolvedValue(form));
}

describe("POST private slide-content upload authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(authorizeChapterAction).mockResolvedValue({ ok: true, actor: {} } as never);
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValue({ id: SLIDE } as never);
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await rm(path.join(process.cwd(), "public", "uploads", "slide-content", CHAPTER), { recursive: true, force: true });
  });

  it("rejects an LT user with a PPT plan before a foreign chapter body can be read", async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { id: "lt-user", role: "LT_MEMBER", chapterId: CHAPTER, planKeys: ["ppt"] },
    } as never);
    vi.mocked(authorizeChapterAction).mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    } as never);
    const formData = vi.fn();

    const response = await POST(request(formData), {
      params: Promise.resolve({ chapterId: FOREIGN_CHAPTER, slideId: SLIDE }),
    });

    expect(response.status).toBe(403);
    expect(authorizeChapterAction).toHaveBeenCalledWith(expect.anything(), FOREIGN_CHAPTER, "ppt.edit");
    expect(formData).not.toHaveBeenCalled();
  });

  it("rejects a slide absent from the authorized chapter before a file can be written", async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { id: "admin-user", role: "SUPER_ADMIN", chapterId: null, planKeys: ["ppt"] },
    } as never);
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValue(null as never);
    const formData = vi.fn();

    const response = await POST(request(formData), {
      params: Promise.resolve({ chapterId: CHAPTER, slideId: "foreign-slide" }),
    });

    expect(response.status).toBe(404);
    expect(formData).not.toHaveBeenCalled();
  });

  it("retains a private source-bound job when verification lasts longer than two seconds", async () => {
    vi.stubGlobal("fetch", vi.fn((_url: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((resolve, reject) => {
      const sourcePath = JSON.parse(String(init?.body)).path as string;
      const timer = setTimeout(() => resolve(Response.json({
        jobId: "00000000-0000-4000-8000-000000000004",
        status: "QUEUED",
        source_path: sourcePath,
        source_size: VIDEO_BYTES.length,
        source_sha256: createHash("sha256").update(VIDEO_BYTES).digest("hex"),
        derived_path: "/app/data/transcodes/source/job/derivative.mp4",
        derived_size: null,
        derived_sha256: null,
      }, { status: 202 })), 4_000);
      init?.signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(Object.assign(new Error("request aborted"), { name: "AbortError" }));
      }, { once: true });
    })));

    const response = await POST(videoRequest(), {
      params: Promise.resolve({ chapterId: CHAPTER, slideId: SLIDE }),
    });

    expect(await response.json()).toMatchObject({
      sourceFileUrl: expect.stringContaining(`/uploads/slide-content/${CHAPTER}/${SLIDE}/`),
      transcodeStatus: "QUEUED",
      transcodeReceipt: { jobId: "00000000-0000-4000-8000-000000000004" },
    });
  }, 10_000);
});
