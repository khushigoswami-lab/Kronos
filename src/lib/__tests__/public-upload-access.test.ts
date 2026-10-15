import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/prisma", () => ({ prisma: { chapter: { findUnique: vi.fn() }, member: { findFirst: vi.fn() }, memberProfile: { findFirst: vi.fn() } } }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: vi.fn(async () => ({ ok: false })), authorizePlatformAction: vi.fn(async () => ({ ok: false })) }));
import { prisma } from "../prisma";
import { mayReadUploadedMedia } from "../public-upload-access";
import { createSignedPublicPinCookie, getPublicPinCookieName } from "../public-pin";
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("APP_SECRET", "synthetic-k4-only-0123456789abcdef0123456789");
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ id: "synthetic-a", settings: { publicPin: "1234" } } as never);
});
afterEach(() => vi.unstubAllEnvs());
const request = (id?: string) => new NextRequest("http://localhost/uploads/member.jpg", { headers: id ? { cookie: `${getPublicPinCookieName(id)}=${createSignedPublicPinCookie(id)}` } : {} });
it("refuses anonymous media before any member/profile query", async () => {
  expect(await mayReadUploadedMedia(request(), ["members", "synthetic.jpg"])).toBe(false);
  expect(prisma.memberProfile.findFirst).not.toHaveBeenCalled();
  expect(prisma.member.findFirst).not.toHaveBeenCalled();
});
it("binds canonical member media to the authorized chapter and member", async () => {
  vi.mocked(prisma.member.findFirst).mockResolvedValue({ id: "synthetic-member" } as never);
  expect(await mayReadUploadedMedia(request("synthetic-a"), ["synthetic-a", "synthetic-member", "photo.jpg"])).toBe(true);
  expect(prisma.member.findFirst).toHaveBeenCalledWith({ where: { id: "synthetic-member", chapterId: "synthetic-a" }, select: { id: true } });
});
it("legacy media lookup is scoped to authorized chapters and exact URLs", async () => {
  vi.mocked(prisma.memberProfile.findFirst).mockResolvedValue(null);
  expect(await mayReadUploadedMedia(request("synthetic-a"), ["members", "foreign.jpg"])).toBe(false);
  expect(prisma.memberProfile.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ member: { chapterId: { in: ["synthetic-a"] } }, OR: expect.arrayContaining([{ memberPhotoUrl: "/uploads/members/foreign.jpg" }]) }) }));
});
