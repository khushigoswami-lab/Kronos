import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { installPublicPinFixture, withTestPublicPin } from "@/test/public-pin-fixture";
import { createSignedPublicPinCookie, getPublicPinCookieName } from "@/lib/public-pin";
import { ambiguousXmlCases, encodedSvgCases, svgOtpCookie, svgOtpGrant, svgOtpKey } from "@/test/svg-encoding-fixture";

vi.mock("fs/promises", () => ({ mkdir: vi.fn(), writeFile: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { memberProfile: { findUnique: vi.fn() }, profileAccessGrant: { findUnique: vi.fn() } } }));
vi.mock("@/lib/profile-consolidation-route-adapter", () => ({ resolvePublicProfileAliasWithPrisma: vi.fn() }));
import { mkdir, writeFile } from "fs/promises";
import { prisma } from "@/lib/prisma";
import { resolvePublicProfileAliasWithPrisma } from "@/lib/profile-consolidation-route-adapter";
import { POST } from "./route";

const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
const jpeg = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAH/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdABmX/9k=", "base64");

installPublicPinFixture();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue({
    id: "s4-3-profile", member: { id: "s4-3-member", chapterId: "s4-3-chapter", email: "fixture@company.co.in", status: "ACTIVE", chapter: withTestPublicPin({ id: "s4-3-chapter", status: "ACTIVE", settings: {} }) },
  } as never);
  vi.mocked(resolvePublicProfileAliasWithPrisma).mockResolvedValue({ kind: "RETAIN_SOURCE" });
});

function request(file: File, type: string, pinChapter: string | null = "s4-3-chapter", otp = false) {
  const form = new FormData();
  form.set("file", file);
  form.set("type", type);
  form.set("token", "s4-3-profile-token");
  return new NextRequest("http://localhost/api/profile/upload", {
    method: "POST", body: form,
    headers: { cookie: [pinChapter ? `${getPublicPinCookieName(pinChapter)}=${createSignedPublicPinCookie(pinChapter)}` : "", otp ? svgOtpCookie() : ""].filter(Boolean).join("; ") },
  });
}

describe.each(["member-photo", "company-logo"])("S4.3 legacy %s upload", (kind) => {
  it.each([...encodedSvgCases, ...ambiguousXmlCases])("rejects %s after real signed PIN/OTP without storage", async (_label, bytes) => {
    vi.stubEnv("PROFILE_ACCESS_SIGNING_KEY", svgOtpKey);
    vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue({
      id: "s4-3-profile", member: { id: "s4-3-member", chapterId: "s4-3-chapter", email: "fixture@company.co.in", status: "ACTIVE", chapter: withTestPublicPin({ id: "s4-3-chapter", status: "ACTIVE", settings: { requireProfileOtp: true } }) },
    } as never);
    vi.mocked(prisma.profileAccessGrant.findUnique).mockResolvedValue(svgOtpGrant() as never);
    const response = await POST(request(new File([Uint8Array.from(bytes)], "portrait.png", { type: "image/png" }), kind, "s4-3-chapter", true));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/SVG.*(?:PNG|JPG)/i);
    expect(prisma.profileAccessGrant.findUnique).toHaveBeenCalledOnce();
    expect(mkdir).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });
  it.each([["png", "image/png", png], ["jpg", "image/jpeg", jpeg]])("persists %s after real signed PIN/OTP", async (ext, type, bytes) => {
    vi.stubEnv("PROFILE_ACCESS_SIGNING_KEY", svgOtpKey);
    vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue({
      id: "s4-3-profile", member: { id: "s4-3-member", chapterId: "s4-3-chapter", email: "fixture@company.co.in", status: "ACTIVE", chapter: withTestPublicPin({ id: "s4-3-chapter", status: "ACTIVE", settings: { requireProfileOtp: true } }) },
    } as never);
    vi.mocked(prisma.profileAccessGrant.findUnique).mockResolvedValue(svgOtpGrant() as never);
    const response = await POST(request(new File([Uint8Array.from(bytes)], `portrait.${ext}`, { type }), kind, "s4-3-chapter", true));
    expect(response.status).toBe(200);
    expect(writeFile).toHaveBeenCalledWith(expect.any(String), bytes);
    expect(prisma.profileAccessGrant.findUnique).toHaveBeenCalledOnce();
  });

  it.each(["foreign-member", "inactive-member"])("denies %s before encoded SVG inspection", async (reason) => {
    vi.stubEnv("PROFILE_ACCESS_SIGNING_KEY", svgOtpKey);
    vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue({
      id: "s4-3-profile", member: { id: "s4-3-member", chapterId: "s4-3-chapter", email: "fixture@company.co.in", status: reason === "inactive-member" ? "INACTIVE" : "ACTIVE", chapter: withTestPublicPin({ id: "s4-3-chapter", status: "ACTIVE", settings: { requireProfileOtp: true } }) },
    } as never);
    vi.mocked(prisma.profileAccessGrant.findUnique).mockResolvedValue({ ...svgOtpGrant(), memberId: "foreign-member" } as never);
    const response = await POST(request(new File([Uint8Array.from(encodedSvgCases[1][1])], "portrait.png", { type: "image/png" }), kind, "s4-3-chapter", true));
    expect(response.status).toBe(reason === "inactive-member" ? 404 : 403);
    expect(mkdir).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });
  it("requires real OTP access before inspecting a Unicode SVG", async () => {
    vi.stubEnv("PROFILE_ACCESS_SIGNING_KEY", "synthetic-k4-otp-key");
    vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue({
      id: "s4-3-profile", member: { id: "s4-3-member", chapterId: "s4-3-chapter", email: "fixture@company.co.in", status: "ACTIVE", chapter: withTestPublicPin({ id: "s4-3-chapter", status: "ACTIVE", settings: { requireProfileOtp: true } }) },
    } as never);
    const response = await POST(request(new File([Uint8Array.from(encodedSvgCases[1][1])], "photo.png", { type: "image/png" }), kind));
    expect(response.status).toBe(401);
    expect((await response.json()).error).toMatch(/verification/i);
    expect(mkdir).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });
  it.each([
    ["upper-case extension", "photo.SVG", "image/png", Buffer.from(svg)],
    ["SVG MIME with PNG name", "photo.png", "image/svg+xml", Buffer.from(svg)],
    ["renamed SVG", "photo.jpg", "image/jpeg", Buffer.from(svg)],
    ["Unicode namespace", "photo.png", "image/png", Buffer.from('<é:svg xmlns:é="http://www.w3.org/2000/svg"/>')],
    ["Unicode supplementary namespace", "photo.png", "image/png", Buffer.from('<𐀀:svg xmlns:𐀀="http://www.w3.org/2000/svg"/>')],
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

  it.each([null, "foreign-chapter"])("denies a missing/foreign PIN (%s) before disguised SVG reaches storage", async (pinChapter) => {
    const response = await POST(request(new File([Uint8Array.from(encodedSvgCases[1][1])], "photo.png", { type: "image/png" }), kind, pinChapter));
    expect(response.status).toBe(401);
    expect(prisma.memberProfile.findUnique).toHaveBeenCalledExactlyOnceWith({
      where: { profileToken: "s4-3-profile-token" },
      select: { member: { select: { chapter: { select: { id: true, settings: true } } } } },
    });
    expect(resolvePublicProfileAliasWithPrisma).not.toHaveBeenCalled();
    expect(mkdir).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });
});

it("preserves legacy product SVG behavior outside member-photo/logo scope", async () => {
  const response = await POST(request(new File([svg], "product.svg", { type: "image/svg+xml" }), "product-photo"));
  expect(response.status).toBe(200);
  expect(writeFile).toHaveBeenCalledWith(expect.any(String), Buffer.from(svg));
});
