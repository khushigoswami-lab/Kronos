// P08: the public upload response must retain the immutable source URL while
// a separate optimization is merely queued.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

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

function uploadRequest(): NextRequest {
  const form = new FormData();
  form.set("file", new File([new Uint8Array([1, 2, 3, 4])], "source.mp4", { type: "video/mp4" }));
  form.set("memberId", MEMBER_ID);
  form.set("category", "video");
  return { formData: vi.fn().mockResolvedValue(form) } as unknown as NextRequest;
}

describe("POST /api/public/:token/upload", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(resolveChapterByToken).mockResolvedValue({ id: "chapter-1" } as never);
    vi.mocked(prisma.member.findFirst).mockResolvedValue({ id: MEMBER_ID } as never);
    vi.mocked(validateFile).mockReturnValue(null);
    vi.mocked(saveFile).mockResolvedValue("/uploads/chapter-1/member-1/video-v1.mp4");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      status: "transcoding",
      path: "/app/uploads/chapter-1/member-1/video-v1.mp4",
    }), { status: 202, headers: { "content-type": "application/json" } })));
  });

  it("returns the original immutable URL and marks the derivative as queued", async () => {
    const response = await POST(uploadRequest(), {
      params: Promise.resolve({ token: TOKEN }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      url: "/uploads/chapter-1/member-1/video-v1.mp4",
      size: 4,
      originalSize: 4,
      transcoded: false,
      transcodeStatus: "QUEUED",
    });
  });
});
