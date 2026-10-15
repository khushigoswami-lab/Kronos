import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("fs/promises", () => ({ mkdir: vi.fn(), writeFile: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { memberProfile: { findUnique: vi.fn() } } }));
vi.mock("@/lib/profile-access", () => ({ requireProfileAccess: vi.fn() }));
vi.mock("@/lib/profile-consolidation-route-adapter", () => ({ resolvePublicProfileAliasWithPrisma: vi.fn() }));
import { mkdir, writeFile } from "fs/promises";
import { prisma } from "@/lib/prisma";
import { requireProfileAccess } from "@/lib/profile-access";
import { resolvePublicProfileAliasWithPrisma } from "@/lib/profile-consolidation-route-adapter";
import { POST } from "./route";

const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
const jpeg = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAH/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdABmX/9k=", "base64");

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue({
    id: "s4-3-profile", member: { id: "s4-3-member", chapterId: "s4-3-chapter", email: "fixture@example.test", status: "ACTIVE", chapter: { status: "ACTIVE", settings: {} } },
  } as never);
  vi.mocked(requireProfileAccess).mockResolvedValue({ ok: true, required: false });
  vi.mocked(resolvePublicProfileAliasWithPrisma).mockResolvedValue({ kind: "RETAIN_SOURCE" });
  expect(vi.isMockFunction(writeFile)).toBe(true);
  expect(vi.isMockFunction(prisma.memberProfile.findUnique)).toBe(true);
});

function request(file: File, type: string) {
  const form = new FormData();
  form.set("file", file);
  form.set("type", type);
  form.set("token", "s4-3-profile-token");
  return new NextRequest("http://localhost/api/profile/upload", { method: "POST", body: form });
}

describe.each(["member-photo", "company-logo"])("S4.3 legacy %s upload", (kind) => {
  it.each([
    ["upper-case extension", "photo.SVG", "image/png", Buffer.from(svg)],
    ["SVG MIME with PNG name", "photo.png", "image/svg+xml", Buffer.from(svg)],
    ["renamed SVG", "photo.jpg", "image/jpeg", Buffer.from(svg)],
    ["UTF-16 SVG", "photo.png", "image/png", Buffer.from(`\ufeff${svg}`, "utf16le")],
    ["XML preamble beyond header sniff", "photo.png", "image/png", Buffer.from(`<!--${"x".repeat(9000)}--><s:svg xmlns:s="http://www.w3.org/2000/svg"/>`)],
  ])("refuses %s clearly without creating a directory or writing", async (_label, name, type, bytes) => {
    const response = await POST(request(new File([Uint8Array.from(bytes)], name, { type }), kind));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/SVG.*(?:PNG|JPG)/i);
    expect(mkdir).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });

  it.each(["png", "JPG"])("retains %s support and original bytes", async (ext) => {
    const bytes = ext === "png" ? png : jpeg;
    const response = await POST(request(new File([Uint8Array.from(bytes)], `photo.${ext}`, { type: ext === "png" ? "image/png" : "image/jpeg" }), kind));
    expect(response.status).toBe(200);
    expect((await response.json()).filename).toMatch(new RegExp(`\\.${ext.toLowerCase()}$`));
    expect(writeFile).toHaveBeenCalledWith(expect.any(String), bytes);
  });
});

it("preserves legacy product SVG behavior outside member-photo/logo scope", async () => {
  const response = await POST(request(new File([svg], "product.svg", { type: "image/svg+xml" }), "product-photo"));
  expect(response.status).toBe(200);
  expect(writeFile).toHaveBeenCalledWith(expect.any(String), Buffer.from(svg));
});
