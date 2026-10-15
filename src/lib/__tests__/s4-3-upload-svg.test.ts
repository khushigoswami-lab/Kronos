import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// Keep real validators, storage orchestration and public POST; intercept only
// filesystem, authentication, database and transcode service boundaries.
const storage = vi.hoisted(() => ({
  mkdir: vi.fn(), readdir: vi.fn(), open: vi.fn(), writeFile: vi.fn(), close: vi.fn(),
}));
vi.mock("fs", () => ({ default: { promises: storage } }));
vi.mock("@/lib/prisma", () => ({ prisma: { member: { findFirst: vi.fn() } } }));
vi.mock("@/lib/public-token", () => ({ resolveChapterByToken: vi.fn() }));
vi.mock("@/lib/profile-access", () => ({ requireProfileAccess: vi.fn() }));
vi.mock("@/lib/uploads/video-transcode", () => ({
  fetchVideoTranscode: vi.fn(() => { throw new Error("Unexpected service request"); }),
}));

import { saveFile, validateFile } from "@/lib/upload";
import { prisma } from "@/lib/prisma";
import { resolveChapterByToken } from "@/lib/public-token";
import { requireProfileAccess } from "@/lib/profile-access";
import { POST } from "@/app/api/public/[token]/upload/route";

const svg = '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
const jpeg = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAH/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdABmX/9k=", "base64");

beforeEach(() => {
  vi.clearAllMocks();
  storage.mkdir.mockResolvedValue(undefined);
  storage.readdir.mockResolvedValue([]);
  storage.open.mockResolvedValue({ writeFile: storage.writeFile, close: storage.close });
  storage.writeFile.mockResolvedValue(undefined);
  storage.close.mockResolvedValue(undefined);
  vi.mocked(resolveChapterByToken).mockResolvedValue({ id: "s4-3-chapter", settings: {} } as never);
  vi.mocked(prisma.member.findFirst).mockResolvedValue({ id: "s4-3-member", email: "fixture@example.test", status: "ACTIVE" } as never);
  vi.mocked(requireProfileAccess).mockResolvedValue({ ok: true, required: false });
  expect(vi.isMockFunction(storage.open)).toBe(true);
  expect(vi.isMockFunction(prisma.member.findFirst)).toBe(true);
});

function request(file: File, category: string) {
  const form = new FormData();
  form.set("file", file);
  form.set("category", category);
  form.set("memberId", "s4-3-member");
  return new NextRequest("http://localhost/api/public/s4-3-token/upload", { method: "POST", body: form });
}

describe.each(["photo", "logo"] as const)("S4.3 public %s upload", (category) => {
  it.each([
    ["portrait.SVG", "image/png"],
    ["portrait.png", "image/svg+xml"],
    ["portrait.svgz", "image/jpeg"],
    ["portrait.SvG ", "image/jpeg"],
  ])("returns actionable 400 for SVG metadata %s (%s) without writing", async (name, type) => {
    const file = new File([svg], name, { type });
    const response = await POST(request(file, category), { params: Promise.resolve({ token: "s4-3-token" }) });
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/SVG.*(?:PNG|JPG)/i);
    expect(storage.mkdir).not.toHaveBeenCalled();
    expect(storage.open).not.toHaveBeenCalled();
  });

  it.each([
    ["UTF-8", Buffer.from(svg)],
    ["UTF-16", Buffer.from(`\ufeff${svg}`, "utf16le")],
    ["long prefixed XML", Buffer.from(`<!--${"x".repeat(9000)}--><s:svg xmlns:s="http://www.w3.org/2000/svg"/>`)],
  ])("blocks disguised %s SVG bytes before storage; K must map the rejection to HTTP 400", async (_label, bytes) => {
    const file = new File([Uint8Array.from(bytes)], "portrait.png", { type: "image/png" });
    await expect(POST(request(file, category), { params: Promise.resolve({ token: "s4-3-token" }) }))
      .rejects.toThrow(/SVG.*(?:PNG|JPG)/i);
    expect(storage.mkdir).not.toHaveBeenCalled();
    expect(storage.open).not.toHaveBeenCalled();
  });

  it.each([["png", "image/png", png], ["JPG", "image/jpeg", jpeg]])("still persists %s bytes and returns a versioned URL", async (ext, type, bytes) => {
    const file = new File([Uint8Array.from(bytes)], `portrait.${ext}`, { type });
    const response = await POST(request(file, category), { params: Promise.resolve({ token: "s4-3-token" }) });
    expect(response.status).toBe(200);
    expect((await response.json()).url).toMatch(new RegExp(`/${category}-v1\\.${ext.toLowerCase()}$`));
    expect(storage.writeFile).toHaveBeenCalledWith(bytes);
  });
});

describe("S4.3 storage guard", () => {
  it("rejects SVG even when saveFile is called without validateFile", async () => {
    await expect(saveFile(new File([svg], "logo.svg", { type: "image/svg+xml" }), "s4-3-chapter", "s4-3-member", "logo"))
      .rejects.toThrow(/SVG.*(?:PNG|JPG)/i);
    expect(storage.mkdir).not.toHaveBeenCalled();
    expect(storage.open).not.toHaveBeenCalled();
  });

  it("leaves product and video metadata validation unchanged", () => {
    expect(validateFile(new File([png], "product.png", { type: "image/png" }), "product")).toBeNull();
    expect(validateFile(new File(["video"], "clip.mp4", { type: "video/mp4" }), "video")).toBeNull();
  });
});
