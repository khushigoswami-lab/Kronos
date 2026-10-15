import { prisma } from "@/lib/prisma";
import { encryptPin } from "@/lib/public-pin";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/chapter-api-access", () => ({ userMayAccessChapterRoute: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { chapter: { findUnique: vi.fn() } } }));
vi.mock("@/lib/chapter-settings-merge", () => ({ mergeChapterSettingsWithRetry: vi.fn() }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: vi.fn() }));
vi.mock("@/lib/chapter-profile-review-policy", () => ({ updateProfileReviewApprovalPolicy: vi.fn() }));

import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { mergeChapterSettingsWithRetry } from "@/lib/chapter-settings-merge";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { updateProfileReviewApprovalPolicy } from "@/lib/chapter-profile-review-policy";
import { GET, PATCH } from "./route";

const chapterId = "chapter-a";
const params = { params: Promise.resolve({ chapterId }) };

function request(body: unknown) {
  return new NextRequest(`http://localhost/api/chapters/${chapterId}/settings`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("PATCH chapter profile OTP policy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(userMayAccessChapterRoute).mockResolvedValue(true);
    vi.mocked(mergeChapterSettingsWithRetry).mockResolvedValue({ maxPerSlide: 6, requireProfileOtp: true });
    vi.mocked(authorizeChapterAction).mockResolvedValue({
      ok: true,
      actor: { userId: "live-admin", capabilities: ["settings.manage"] },
    } as never);
    vi.mocked(updateProfileReviewApprovalPolicy).mockResolvedValue({
      maxPerSlide: 6,
      profileReviewApprovalRoles: ["showrunner"],
    });
  });

  it("requires an authenticated administrator before it merges an OTP policy", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    const response = await PATCH(request({ requireProfileOtp: true }), params);
    expect(response.status).toBe(401);
    expect(mergeChapterSettingsWithRetry).not.toHaveBeenCalled();

    vi.mocked(auth).mockResolvedValue({ user: { id: "showrunner", role: "SHOWRUNNER" } } as never);
    vi.mocked(authorizeChapterAction).mockResolvedValue({
      ok: false,
      response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }),
    } as never);
    const showrunner = await PATCH(request({ requireProfileOtp: true }), params);
    expect(showrunner.status).toBe(403);
    expect(mergeChapterSettingsWithRetry).not.toHaveBeenCalled();
  });

  it("requires live settings authority before reading settings", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "stale-admin", role: "CHAPTER_ADMIN" } } as never);
    vi.mocked(authorizeChapterAction).mockResolvedValue({
      ok: false,
      response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }),
    } as never);

    const response = await GET(new NextRequest(`http://localhost/api/chapters/${chapterId}/settings`), params);

    expect(response.status).toBe(403);
    expect(authorizeChapterAction).toHaveBeenCalledWith(expect.anything(), chapterId, "settings.manage");
    expect(vi.mocked(userMayAccessChapterRoute)).not.toHaveBeenCalled();
  });

  it("requires live settings authority before parsing a general settings patch", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "stale-admin", role: "CHAPTER_ADMIN" } } as never);
    vi.mocked(authorizeChapterAction).mockResolvedValue({
      ok: false,
      response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }),
    } as never);
    const incoming = request({ requireProfileOtp: true });
    const readBody = vi.spyOn(incoming, "json");

    const response = await PATCH(incoming, params);

    expect(response.status).toBe(403);
    expect(authorizeChapterAction).toHaveBeenCalledWith(expect.anything(), chapterId, "settings.manage");
    expect(readBody).not.toHaveBeenCalled();
    expect(mergeChapterSettingsWithRetry).not.toHaveBeenCalled();
  });

  it("requires an owned chapter for a Chapter Administrator", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "admin", role: "CHAPTER_ADMIN" } } as never);
    vi.mocked(authorizeChapterAction).mockResolvedValue({
      ok: false,
      response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }),
    } as never);

    const response = await PATCH(request({ requireProfileOtp: true }), params);

    expect(response.status).toBe(403);
    expect(mergeChapterSettingsWithRetry).not.toHaveBeenCalled();
  });

  it("accepts a boolean policy patch without replacing other settings", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "admin", role: "CHAPTER_ADMIN" } } as never);

    const response = await PATCH(request({ requireProfileOtp: true }), params);

    expect(response.status).toBe(200);
    expect(mergeChapterSettingsWithRetry).toHaveBeenCalledWith(chapterId, { requireProfileOtp: true });
    expect(await response.json()).toEqual({ data: { maxPerSlide: 6, requireProfileOtp: true } });
  });

  it("rejects a string policy value before a settings write", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "admin", role: "CHAPTER_ADMIN" } } as never);

    const response = await PATCH(request({ requireProfileOtp: "true" }), params);

    expect(response.status).toBe(400);
    expect(mergeChapterSettingsWithRetry).not.toHaveBeenCalled();
  });

  it("uses current settings authority and audits a canonical profile-review policy patch", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "stale-admin", role: "CHAPTER_ADMIN" } } as never);

    const response = await PATCH(request({ profileReviewApprovalRoles: ["showrunner"] }), params);

    expect(response.status).toBe(200);
    expect(authorizeChapterAction).toHaveBeenCalledWith(
      expect.objectContaining({ user: expect.objectContaining({ id: "stale-admin" }) }),
      chapterId,
      "settings.manage",
    );
    expect(updateProfileReviewApprovalPolicy).toHaveBeenCalledWith({
      chapterId,
      actorUserId: "live-admin",
      profileReviewApprovalRoles: ["showrunner"],
    });
    expect(mergeChapterSettingsWithRetry).not.toHaveBeenCalled();
  });

  it("rejects a profile-review policy mixed with another settings patch", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "admin", role: "CHAPTER_ADMIN" } } as never);

    const response = await PATCH(
      request({ profileReviewApprovalRoles: ["showrunner"], requireProfileOtp: true }),
      params,
    );

    expect(response.status).toBe(400);
    expect(updateProfileReviewApprovalPolicy).not.toHaveBeenCalled();
    expect(mergeChapterSettingsWithRetry).not.toHaveBeenCalled();
  });

  it("does not let a stale Chapter Admin change the review policy", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "stale-admin", role: "CHAPTER_ADMIN" } } as never);
    const deniedResponse = new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 });
    vi.mocked(authorizeChapterAction).mockResolvedValue({ ok: false, response: deniedResponse } as never);

    const response = await PATCH(request({ profileReviewApprovalRoles: [] }), params);

    expect(response.status).toBe(403);
    expect(updateProfileReviewApprovalPolicy).not.toHaveBeenCalled();
    expect(mergeChapterSettingsWithRetry).not.toHaveBeenCalled();
  });

  it("uses live settings authority when the cached session role is stale", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "promoted-admin", role: "LT_MEMBER" } } as never);
    vi.mocked(authorizeChapterAction).mockResolvedValue({
      ok: true,
      actor: { userId: "promoted-admin", capabilities: ["settings.manage"] },
    } as never);

    const response = await PATCH(request({ profileReviewApprovalRoles: ["vp"] }), params);

    expect(response.status).toBe(200);
    expect(updateProfileReviewApprovalPolicy).toHaveBeenCalledWith({
      chapterId,
      actorUserId: "promoted-admin",
      profileReviewApprovalRoles: ["vp"],
    });
  });
});


afterEach(() => vi.unstubAllEnvs());
it("authorized settings read displays a stored encrypted public PIN", async () => {
  vi.stubEnv("APP_SECRET", "synthetic-k4-only-0123456789abcdef0123456789");
  vi.mocked(auth).mockResolvedValue({ user: { id: "synthetic-admin" } } as never);
  vi.mocked(authorizeChapterAction).mockResolvedValue({ ok: true, actor: { userId: "synthetic-admin" } } as never);
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ settings: { publicPin: encryptPin("7890") } } as never);
  const result = await GET(new NextRequest("http://localhost/settings"), params);
  expect(result.status).toBe(200);
  expect((await result.json()).data.publicPin).toBe("7890");
});
