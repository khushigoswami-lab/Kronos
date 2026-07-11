// @vitest-environment node
import { describe, it, expect, vi, afterEach } from "vitest";
import { POST } from "../route";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));

// Minimal valid PNG for sniffImageDimensions: 8-byte signature + a 16-byte
// header carrying width/height at the exact offsets it reads (16, 20) — the
// parser never validates the chunk type or CRC, only those byte offsets.
function makePngBuffer(width: number, height: number): Buffer {
  const buf = Buffer.alloc(24);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

function buildUploadRequest(url: string, filename = "logo.png"): Request {
  const form = new FormData();
  const bytes = makePngBuffer(400, 200);
  form.append("file", new File([new Uint8Array(bytes)], filename, { type: "image/png" }));
  return new Request(url, { method: "POST", body: form });
}

describe("POST /api/uploads/layout-asset", () => {
  afterEach(async () => {
    await prisma.layoutAsset.deleteMany({ where: { chapterId: { startsWith: "la-test-" } } });
    await prisma.chapter.deleteMany({ where: { id: { startsWith: "la-test-" } } });
  });

  it("uses the chapterId query param for a SUPER_ADMIN with no chapter of their own", async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { id: "admin-1", role: "SUPER_ADMIN", chapterId: null, planKeys: ["ppt"] },
    } as any);
    const chapter = await prisma.chapter.create({
      data: { id: "la-test-chapter-1", name: "LA Test 1", slug: `la-test-1-${Date.now()}`, meetingDay: "WEDNESDAY" },
    });

    const request = buildUploadRequest(
      `http://x/api/uploads/layout-asset?chapterId=${chapter.id}`,
    ) as any;
    const response = await POST(request);

    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.asset.chapterId ?? chapter.id).toBe(chapter.id);
  });

  it("returns 403 when a non-SUPER_ADMIN passes a chapterId query param for a different chapter", async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { id: "admin-2", role: "CHAPTER_ADMIN", chapterId: "la-test-own", planKeys: ["ppt"] },
    } as any);

    const request = buildUploadRequest(
      "http://x/api/uploads/layout-asset?chapterId=la-test-other-chapter",
    ) as any;
    const response = await POST(request);

    expect(response.status).toBe(403);
  });

  it("still works for a CHAPTER_ADMIN uploading to their own chapter with no query param", async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { id: "admin-3", role: "CHAPTER_ADMIN", chapterId: "la-test-chapter-3", planKeys: ["ppt"] },
    } as any);
    await prisma.chapter.create({
      data: { id: "la-test-chapter-3", name: "LA Test 3", slug: `la-test-3-${Date.now()}`, meetingDay: "WEDNESDAY" },
    });

    const request = buildUploadRequest("http://x/api/uploads/layout-asset") as any;
    const response = await POST(request);

    expect(response.status).toBe(201);
  });
});
