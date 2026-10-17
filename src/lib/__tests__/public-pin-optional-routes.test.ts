import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
vi.mock("@/lib/prisma", () => ({ prisma: { member: { findMany: vi.fn() }, rntUploadLog: { findFirst: vi.fn() } } }));
vi.mock("@/lib/public-token", () => ({ resolveChapterByToken: vi.fn() }));
vi.mock("@/lib/rnt-public", () => ({ loadPublicRntLock: vi.fn(), loadLockedMemberStats: vi.fn() }));
import { prisma } from "../prisma";
import { resolveChapterByToken } from "../public-token";
import { createSignedPublicPinCookie, getPublicPinCookieName, requirePublicPin } from "../public-pin";
import { requireProfileAccess } from "../profile-access";
import { loadPublicRntLock } from "../rnt-public";
import { GET as members } from "@/app/api/public/[token]/members/route";
import { POST as upload } from "@/app/api/public/[token]/rnt/upload/route";
import { GET as download } from "@/app/api/public/[token]/rnt/download/[id]/route";
import { GET as status } from "@/app/api/public/[token]/rnt/status/route";
const chapterId = "synthetic-k41";
beforeEach(() => {
  vi.clearAllMocks(); vi.stubEnv("APP_SECRET", "synthetic-k41-only-0123456789abcdef0123456789");
  vi.mocked(resolveChapterByToken).mockResolvedValue({ id: chapterId, settings: {} } as never);
  vi.mocked(prisma.member.findMany).mockResolvedValue([{ id: "synthetic-member", firstName: "Synthetic", lastName: "Fixture" }] as never);
});
afterEach(() => vi.unstubAllEnvs());
const context = () => ({ params: Promise.resolve({ token: "synthetic", id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }) });
it("legacy members API serves an unconfigured-PIN chapter without a cookie", async () => {
  const res = await members(new NextRequest("http://localhost/api/public/synthetic/members"), context());
  expect(res.status).toBe(200); expect((await res.json()).data).toHaveLength(1);
});
it("legacy members API still gates a PIN-configured chapter before queries", async () => {
  vi.mocked(resolveChapterByToken).mockResolvedValue({ id: chapterId, settings: { publicPin: "1234" } } as never);
  expect((await members(new NextRequest("http://localhost/api/public/synthetic/members"), context())).status).toBe(401);
  expect(prisma.member.findMany).not.toHaveBeenCalled();
});
it.each([false, true])("no-PIN R&T routes refuse before lock/body/file access even with old cookie=%s", async stale => {
  const headers = stale ? { cookie: `${getPublicPinCookieName(chapterId)}=${createSignedPublicPinCookie(chapterId)}` } : undefined;
  for (const handler of [upload, download, status]) {
    const req = new NextRequest("http://localhost/api/public/synthetic/rnt/upload", { headers });
    expect((await handler(req, context())).status).toBe(401);
  }
  expect(loadPublicRntLock).not.toHaveBeenCalled(); expect(prisma.rntUploadLog.findFirst).not.toHaveBeenCalled();
});
it("a no-PIN public profile still requires its independent member-bound OTP grant", async () => {
  vi.stubEnv("PROFILE_ACCESS_SIGNING_KEY", "synthetic-k41-profile-access-signing-key");
  const req = new NextRequest("http://localhost/api/public/synthetic/profile");
  const settings = { requireProfileOtp: true };
  expect(await requirePublicPin(req, { id: chapterId, settings })).toBeNull();
  const result = await requireProfileAccess(req, { chapterId, memberId: "synthetic-member", chapterSettings: settings, recipient: "synthetic@example.test" });
  expect(result.ok).toBe(false);
  if (!result.ok) { expect(result.response.status).toBe(401); expect((await result.response.json()).error).toMatch(/verification is required/i); }
});
