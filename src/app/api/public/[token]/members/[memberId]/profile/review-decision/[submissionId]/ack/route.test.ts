import { publicPinTestRequest, withTestPublicPin } from "@/test/public-pin-fixture";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    member: { findFirst: vi.fn() },
    profileSubmission: {
      updateMany: vi.fn(),
    },
  },
}));

vi.mock("@/lib/public-token", () => ({
  resolveChapterByToken: vi.fn(),
}));
vi.mock("@/lib/profile-access", () => ({ requireProfileAccess: vi.fn() }));
vi.mock("@/lib/profile-consolidation-route-adapter", () => ({ resolvePublicProfileAliasForScopedMember: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { resolveChapterByToken } from "@/lib/public-token";
import { requireProfileAccess } from "@/lib/profile-access";
import { resolvePublicProfileAliasForScopedMember } from "@/lib/profile-consolidation-route-adapter";
import { PATCH } from "./route";

const TOKEN = "valid-token-1234567890";
const CHAPTER_ID = "chapter-aaaaa";
const MEMBER_ID = "member-bbbbb";
const SUBMISSION_ID = "submission-ccccc";

const params = {
  params: Promise.resolve({
    token: TOKEN,
    memberId: MEMBER_ID,
    submissionId: SUBMISSION_ID,
  }),
};

const AuthorizedNextRequest = publicPinTestRequest(CHAPTER_ID);

function makeRequest(): NextRequest {
  return new AuthorizedNextRequest(
    `http://localhost/api/public/${TOKEN}/members/${MEMBER_ID}/profile/review-decision/${SUBMISSION_ID}/ack`,
    { method: "PATCH" },
  );
}

const mockChapter = { id: CHAPTER_ID, name: "Kronos", status: "ACTIVE" } as never;
const mockMember = { id: MEMBER_ID, chapterId: CHAPTER_ID, status: "ACTIVE" } as never;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireProfileAccess).mockResolvedValue({ ok: true, required: false } as never);
  vi.mocked(resolvePublicProfileAliasForScopedMember).mockResolvedValue({ kind: "RETAIN_SOURCE" });
});

describe("PATCH /api/public/:token/members/:memberId/profile/review-decision/:submissionId/ack", () => {
  it("sets decisionAcknowledgedAt for an unacknowledged approved/rejected submission", async () => {
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin(mockChapter));
    vi.mocked(prisma.member.findFirst).mockResolvedValue(mockMember);
    vi.mocked(prisma.profileSubmission.updateMany).mockResolvedValue({ count: 1 });

    const res = await PATCH(makeRequest(), params);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toEqual({ ok: true });
    expect(prisma.profileSubmission.updateMany).toHaveBeenCalledWith({
      where: {
        id: SUBMISSION_ID,
        memberId: MEMBER_ID,
        status: { in: ["APPROVED", "REJECTED"] },
        decisionAcknowledgedAt: null,
      },
      data: { decisionAcknowledgedAt: expect.any(Date) },
    });
  });

  it("returns 404 when token/member do not match or nothing is updated", async () => {
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin(mockChapter));
    vi.mocked(prisma.member.findFirst).mockResolvedValue(mockMember);
    vi.mocked(prisma.profileSubmission.updateMany).mockResolvedValue({ count: 0 });

    const res = await PATCH(makeRequest(), params);

    expect(res.status).toBe(404);
  });

  it("returns 404 when the public token is invalid", async () => {
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin(null));

    const res = await PATCH(makeRequest(), params);

    expect(res.status).toBe(404);
    expect(prisma.profileSubmission.updateMany).not.toHaveBeenCalled();
  });

  it("does not acknowledge a decision when profile access is denied", async () => {
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin(mockChapter));
    vi.mocked(prisma.member.findFirst).mockResolvedValue(mockMember);
    vi.mocked(requireProfileAccess).mockResolvedValue({
      ok: false, response: Response.json({ error: "Profile verification is required" }, { status: 401 }),
    } as never);

    const res = await PATCH(makeRequest(), params);

    expect(res.status).toBe(401);
    expect(prisma.profileSubmission.updateMany).not.toHaveBeenCalled();
  });

  it("does not acknowledge a mapped source review decision", async () => {
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin(mockChapter));
    vi.mocked(prisma.member.findFirst).mockResolvedValue(mockMember);
    vi.mocked(resolvePublicProfileAliasForScopedMember).mockResolvedValue({
      kind: "CANONICAL_REDIRECT", canonicalUrl: "/profile/canonical/member", sourceProfileId: "source-profile",
    });
    const response = await PATCH(makeRequest(), params);
    expect(response.status).toBe(409);
    expect(prisma.profileSubmission.updateMany).not.toHaveBeenCalled();
  });
});
