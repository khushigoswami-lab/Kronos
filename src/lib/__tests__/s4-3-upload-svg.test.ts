import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { installPublicPinFixture, withTestPublicPin } from "@/test/public-pin-fixture";
import { createSignedPublicPinCookie, getPublicPinCookieName } from "@/lib/public-pin";
import { ambiguousXmlCases, encodedSvgCases, svgOtpCookie, svgOtpGrant, svgOtpKey } from "@/test/svg-encoding-fixture";

// Keep real validators, storage orchestration and public POST; intercept only
// filesystem, database and transcode service boundaries. PIN/OTP checks are real.
const storage = vi.hoisted(() => ({
  mkdir: vi.fn(), readdir: vi.fn(), open: vi.fn(), writeFile: vi.fn(), close: vi.fn(),
}));
vi.mock("fs", () => ({ default: { promises: storage } }));
vi.mock("@/lib/prisma", () => ({ prisma: { member: { findFirst: vi.fn() }, profileAccessGrant: { findUnique: vi.fn() } } }));
vi.mock("@/lib/public-token", () => ({ resolveChapterByToken: vi.fn() }));
vi.mock("@/lib/uploads/video-transcode", () => ({
  fetchVideoTranscode: vi.fn(() => { throw new Error("Unexpected service request"); }),
}));

import { saveFile, validateFile } from "@/lib/upload";
import { prisma } from "@/lib/prisma";
import { resolveChapterByToken } from "@/lib/public-token";
import { POST } from "@/app/api/public/[token]/upload/route";

const svg = '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
const jpeg = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAH/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdABmX/9k=", "base64");

installPublicPinFixture();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("PROFILE_ACCESS_SIGNING_KEY", "synthetic-s4-3-profile-access-key");
  storage.mkdir.mockResolvedValue(undefined);
  storage.readdir.mockResolvedValue([]);
  storage.open.mockResolvedValue({ writeFile: storage.writeFile, close: storage.close });
  storage.writeFile.mockResolvedValue(undefined);
  storage.close.mockResolvedValue(undefined);
  vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin({ id: "s4-3-chapter", settings: {} }) as never);
  vi.mocked(prisma.member.findFirst).mockResolvedValue({ id: "s4-3-member", email: "fixture@company.co.in", status: "ACTIVE" } as never);
});

function request(file: File, category: string, pinChapter: string | null = "s4-3-chapter", otp = false) {
  const form = new FormData();
  form.set("file", file);
  form.set("category", category);
  form.set("memberId", "s4-3-member");
  return new NextRequest("http://localhost/api/public/s4-3-token/upload", {
    method: "POST", body: form,
    headers: { cookie: [pinChapter ? `${getPublicPinCookieName(pinChapter)}=${createSignedPublicPinCookie(pinChapter)}` : "", otp ? svgOtpCookie() : ""].filter(Boolean).join("; ") },
  });
}

function expectNoStorage() {
  for (const operation of Object.values(storage)) expect(operation).not.toHaveBeenCalled();
}

describe.each(["photo", "logo"] as const)("S4.3 public %s upload", (category) => {
  it.each([...encodedSvgCases, ...ambiguousXmlCases])("rejects %s after real signed PIN/OTP without storage", async (_label, bytes) => {
    vi.stubEnv("PROFILE_ACCESS_SIGNING_KEY", svgOtpKey);
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin({ id: "s4-3-chapter", settings: { requireProfileOtp: true } }) as never);
    vi.mocked(prisma.profileAccessGrant.findUnique).mockResolvedValue(svgOtpGrant() as never);
    const response = await POST(request(new File([Uint8Array.from(bytes)], "portrait.png", { type: "image/png" }), category, "s4-3-chapter", true), { params: Promise.resolve({ token: "s4-3-token" }) });
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/SVG.*(?:PNG|JPG)/i);
    expect(prisma.profileAccessGrant.findUnique).toHaveBeenCalledOnce();
    expectNoStorage();
  });
  it.each([["png", "image/png", png], ["jpg", "image/jpeg", jpeg]])("persists %s after real signed PIN/OTP", async (ext, type, bytes) => {
    vi.stubEnv("PROFILE_ACCESS_SIGNING_KEY", svgOtpKey);
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin({ id: "s4-3-chapter", settings: { requireProfileOtp: true } }) as never);
    vi.mocked(prisma.profileAccessGrant.findUnique).mockResolvedValue(svgOtpGrant() as never);
    const response = await POST(request(new File([Uint8Array.from(bytes)], `portrait.${ext}`, { type }), category, "s4-3-chapter", true), { params: Promise.resolve({ token: "s4-3-token" }) });
    expect(response.status).toBe(200);
    expect(storage.writeFile).toHaveBeenCalledWith(bytes);
    expect(prisma.profileAccessGrant.findUnique).toHaveBeenCalledOnce();
  });

  it("denies a signed foreign-member OTP before encoded SVG inspection", async () => {
    vi.stubEnv("PROFILE_ACCESS_SIGNING_KEY", svgOtpKey);
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin({ id: "s4-3-chapter", settings: { requireProfileOtp: true } }) as never);
    vi.mocked(prisma.profileAccessGrant.findUnique).mockResolvedValue({ ...svgOtpGrant(), memberId: "foreign-member" } as never);
    const response = await POST(request(new File([Uint8Array.from(encodedSvgCases[1][1])], "portrait.png", { type: "image/png" }), category, "s4-3-chapter", true), { params: Promise.resolve({ token: "s4-3-token" }) });
    expect(response.status).toBe(403);
    expectNoStorage();
  });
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
    expectNoStorage();
  });

  it.each([
    ["UTF-8", Buffer.from(svg)],
    ["Unicode namespace", Buffer.from('<é:svg xmlns:é="http://www.w3.org/2000/svg"/>')],
    ["Unicode supplementary namespace", Buffer.from('<𐀀:svg xmlns:𐀀="http://www.w3.org/2000/svg"/>')],
    ["UTF-16", Buffer.from(`\ufeff${svg}`, "utf16le")],
    ["long prefixed XML", Buffer.from(`<!--${"x".repeat(9000)}--><s:svg xmlns:s="http://www.w3.org/2000/svg"/>`)],
  ])("returns actionable 400 for disguised %s SVG bytes before storage with a valid PIN", async (_label, bytes) => {
    const file = new File([Uint8Array.from(bytes)], "portrait.png", { type: "image/png" });
    const response = await POST(request(file, category), { params: Promise.resolve({ token: "s4-3-token" }) });
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/SVG.*(?:PNG|JPG)/i);
    expectNoStorage();
  });

  it.each([["png", "image/png", png], ["JPG", "image/jpeg", jpeg]])("still persists %s bytes and returns a versioned URL", async (ext, type, bytes) => {
    const file = new File([Uint8Array.from(bytes)], `portrait.${ext}`, { type });
    const response = await POST(request(file, category), { params: Promise.resolve({ token: "s4-3-token" }) });
    expect(response.status).toBe(200);
    expect((await response.json()).url).toMatch(new RegExp(`/${category}-v1\\.${ext.toLowerCase()}$`));
    expect(storage.writeFile).toHaveBeenCalledWith(bytes);
  });

  it.each([null, "foreign-chapter"])("denies missing/foreign PIN (%s) before reading multipart data or storage", async (pinChapter) => {
    const upload = request(new File([Uint8Array.from(encodedSvgCases[1][1])], "portrait.png", { type: "image/png" }), category, pinChapter);
    const readForm = vi.spyOn(upload, "formData");
    const response = await POST(upload, { params: Promise.resolve({ token: "s4-3-token" }) });
    expect(response.status).toBe(401);
    expect(readForm).not.toHaveBeenCalled();
    expect(prisma.member.findFirst).not.toHaveBeenCalled();
    expectNoStorage();
  });

  it("preserves the real OTP denial after a valid PIN and before SVG storage", async () => {
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin({ id: "s4-3-chapter", settings: { requireProfileOtp: true } }) as never);
    const response = await POST(request(new File([Uint8Array.from(encodedSvgCases[1][1])], "portrait.png", { type: "image/png" }), category), { params: Promise.resolve({ token: "s4-3-token" }) });
    expect(response.status).toBe(401);
    expect((await response.json()).error).toMatch(/verification/i);
    expectNoStorage();
  });

  it("refuses a member outside the active chapter scope before storage", async () => {
    vi.mocked(prisma.member.findFirst).mockResolvedValue(null);
    const response = await POST(request(new File([Uint8Array.from(encodedSvgCases[1][1])], "portrait.png", { type: "image/png" }), category), { params: Promise.resolve({ token: "s4-3-token" }) });
    expect(response.status).toBe(404);
    expect(prisma.member.findFirst).toHaveBeenCalledWith({ where: { id: "s4-3-member", chapterId: "s4-3-chapter", status: "ACTIVE" } });
    expectNoStorage();
  });
});

describe("S4.3 storage guard", () => {
  it.each(["product", "video"] as const)("preserves direct %s storage scope for original bytes", async (category) => {
    const bytes = encodedSvgCases[1][1];
    await expect(saveFile(new File([Uint8Array.from(bytes)], "synthetic.mp4", { type: category === "video" ? "video/mp4" : "image/png" }), "s4-3-chapter", "s4-3-member", category)).resolves.toContain("/uploads/s4-3-chapter/s4-3-member/");
    expect(storage.writeFile).toHaveBeenCalledWith(bytes);
  });
  describe.each(["photo", "logo"] as const)("direct %s", (category) => {
    it.each([...encodedSvgCases, ...ambiguousXmlCases])("rejects %s without validateFile or any filesystem operation", async (_label, bytes) => {
      await expect(saveFile(new File([Uint8Array.from(bytes)], "portrait.png", { type: "image/png" }), "s4-3-chapter", "s4-3-member", category))
        .rejects.toThrow(/SVG.*(?:PNG|JPG)/i);
      expectNoStorage();
    });
  });
  it.each(["é", "𐀀"])("rejects Unicode namespace %s for direct photo storage", async (prefix) => {
    const bytes = Buffer.from(`<${prefix}:svg xmlns:${prefix}="http://www.w3.org/2000/svg"/>`);
    await expect(saveFile(new File([bytes], "portrait.png", { type: "image/png" }), "s4-3-chapter", "s4-3-member", "photo"))
      .rejects.toThrow(/SVG.*(?:PNG|JPG)/i);
    expectNoStorage();
  });
  it.each([
    ["metadata", "logo.svg", "image/svg+xml", Buffer.from(svg)],
    ["disguised UTF-8", "logo.png", "image/png", Buffer.from(svg)],
    ["Unicode namespace", "logo.png", "image/png", Buffer.from('<é:svg xmlns:é="http://www.w3.org/2000/svg"/>')],
    ["Unicode supplementary namespace", "logo.png", "image/png", Buffer.from('<𐀀:svg xmlns:𐀀="http://www.w3.org/2000/svg"/>')],
    ["disguised UTF-16", "logo.png", "image/png", Buffer.from(`\ufeff${svg}`, "utf16le")],
    ["full buffer", "logo.jpg", "image/jpeg", Buffer.from(`<!--${"x".repeat(9000)}--><svg/>`)],
  ])("rejects %s SVG even when saveFile is called without validateFile", async (_label, name, type, bytes) => {
    await expect(saveFile(new File([Uint8Array.from(bytes)], name, { type }), "s4-3-chapter", "s4-3-member", "logo"))
      .rejects.toThrow(/SVG.*(?:PNG|JPG)/i);
    expectNoStorage();
  });

  it("does not translate an unrelated storage error into an SVG rejection", async () => {
    const failure = new Error("Synthetic storage failure");
    storage.mkdir.mockRejectedValueOnce(failure);
    await expect(POST(request(new File([png], "photo.png", { type: "image/png" }), "photo"), { params: Promise.resolve({ token: "s4-3-token" }) }))
      .rejects.toBe(failure);
    expect(storage.open).not.toHaveBeenCalled();
    expect(storage.writeFile).not.toHaveBeenCalled();
  });

  it("leaves product and video metadata validation unchanged", () => {
    expect(validateFile(new File([png], "product.png", { type: "image/png" }), "product")).toBeNull();
    expect(validateFile(new File(["video"], "clip.mp4", { type: "video/mp4" }), "video")).toBeNull();
  });
});
