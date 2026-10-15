import { publicPinTestRequest, withTestPublicPin } from "@/test/public-pin-fixture";
// Unit tests for the public profile status endpoint.
//
// Returns metadata-only summary of the member's latest pending submission
// and most-recent approval timestamp. NOT OTP-gated (no submission contents
// are exposed — only timestamps + a field count).

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    member: { findFirst: vi.fn() },
    profileSubmission: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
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
import { GET } from "./route";

const TOKEN = "valid-token-1234567890";
const CHAPTER_ID = "chapter-aaaaa";
const MEMBER_ID = "member-bbbbb";

const AuthorizedNextRequest = publicPinTestRequest(CHAPTER_ID);

function makeRequest(): NextRequest {
  return new AuthorizedNextRequest(
    `http://localhost/api/public/${TOKEN}/members/${MEMBER_ID}/profile/status`,
    { method: "GET" }
  );
}

const params = { params: Promise.resolve({ token: TOKEN, memberId: MEMBER_ID }) };

const mockChapter = { id: CHAPTER_ID, name: "Kronos", status: "ACTIVE" } as never;
const mockMember = { id: MEMBER_ID, chapterId: CHAPTER_ID, status: "ACTIVE" } as never;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireProfileAccess).mockResolvedValue({ ok: true, required: false } as never);
  vi.mocked(resolvePublicProfileAliasForScopedMember).mockResolvedValue({ kind: "RETAIN_SOURCE" });
  vi.mocked(prisma.profileSubmission.findMany).mockResolvedValue([]);
});

describe("GET /api/public/:token/members/:memberId/profile/status", () => {
  it("returns 404 when token is invalid", async () => {
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin(null));
    const res = await GET(makeRequest(), params);
    expect(res.status).toBe(404);
  });

  it("does not disclose status when an ON-policy access check denies the request", async () => {
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin(mockChapter));
    vi.mocked(prisma.member.findFirst).mockResolvedValue(mockMember);
    vi.mocked(requireProfileAccess).mockResolvedValue({
      ok: false, response: Response.json({ error: "Profile verification is required" }, { status: 401 }),
    } as never);

    const res = await GET(makeRequest(), params);

    expect(res.status).toBe(401);
    expect(prisma.profileSubmission.findFirst).not.toHaveBeenCalled();
  });

  it("returns 404 when member is missing/inactive", async () => {
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin(mockChapter));
    vi.mocked(prisma.member.findFirst).mockResolvedValue(null);

    const res = await GET(makeRequest(), params);
    expect(res.status).toBe(404);
  });

  it("redirects an exact mapped source route before exposing review metadata", async () => {
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin(mockChapter));
    vi.mocked(prisma.member.findFirst).mockResolvedValue(mockMember);
    vi.mocked(resolvePublicProfileAliasForScopedMember).mockResolvedValue({
      kind: "CANONICAL_REDIRECT", canonicalUrl: "/profile/canonical/member", sourceProfileId: "source-profile",
    });
    const response = await GET(makeRequest(), params);
    expect(response.status).toBe(307);
    expect(prisma.profileSubmission.findFirst).not.toHaveBeenCalled();
  });

  it("returns nulls when no submissions exist", async () => {
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin(mockChapter));
    vi.mocked(prisma.member.findFirst).mockResolvedValue(mockMember);
    vi.mocked(prisma.profileSubmission.findFirst)
      .mockResolvedValueOnce(null) // pending
      .mockResolvedValueOnce(null); // approved

    const res = await GET(makeRequest(), params);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toEqual({
      pendingSubmission: null,
      lastApprovedAt: null,
      reviewDecision: null,
    });
  });

  it("returns pending submission with field count + last approved timestamp", async () => {
    const submittedAt = new Date("2026-04-27T11:00:00Z");
    const reviewedAt = new Date("2026-04-20T08:30:00Z");

    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin(mockChapter));
    vi.mocked(prisma.member.findFirst).mockResolvedValue(mockMember);
    vi.mocked(prisma.profileSubmission.findFirst)
      .mockResolvedValueOnce({
        id: "sub-1",
        submittedAt,
        submittedData: { a: 1, b: 2, c: 3 },
        status: "PENDING",
      } as never)
      .mockResolvedValueOnce({
        id: "sub-0",
        reviewedAt,
        status: "APPROVED",
      } as never);

    const res = await GET(makeRequest(), params);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.pendingSubmission).toEqual({
      id: "sub-1",
      submittedAt: submittedAt.toISOString(),
      fieldCount: 3,
    });
    expect(json.lastApprovedAt).toBe(reviewedAt.toISOString());
  });

  it("returns the latest unacknowledged review decision without submittedData", async () => {
    const reviewedAt = new Date("2026-08-18T10:00:00Z");

    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin(mockChapter));
    vi.mocked(prisma.member.findFirst).mockResolvedValue(mockMember);
    vi.mocked(prisma.profileSubmission.findFirst)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: "sub-approved",
        reviewedAt,
        status: "APPROVED",
      } as never);
    vi.mocked(prisma.profileSubmission.findMany).mockResolvedValue([
      {
        id: "sub-rejected",
        status: "REJECTED",
        rejectReason: "Please match the BNI roster name",
        reviewedAt,
        decisionAcknowledgedAt: null,
        submittedData: { shouldNotLeak: true },
      } as never,
    ]);

    const res = await GET(makeRequest(), params);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.reviewDecision).toEqual({
      id: "sub-rejected",
      status: "REJECTED",
      rejectReason: "Please match the BNI roster name",
      reviewedAt: reviewedAt.toISOString(),
    });
    expect(JSON.stringify(json)).not.toContain("shouldNotLeak");
    expect(prisma.profileSubmission.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: {
          id: true,
          status: true,
          rejectReason: true,
          reviewedAt: true,
          decisionAcknowledgedAt: true,
        },
      }),
    );
  });

  it("returns fieldCount=0 if submittedData is not a plain object", async () => {
    const submittedAt = new Date("2026-04-27T11:00:00Z");
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin(mockChapter));
    vi.mocked(prisma.member.findFirst).mockResolvedValue(mockMember);
    vi.mocked(prisma.profileSubmission.findFirst)
      .mockResolvedValueOnce({
        id: "sub-1",
        submittedAt,
        submittedData: null,
        status: "PENDING",
      } as never)
      .mockResolvedValueOnce(null);

    const res = await GET(makeRequest(), params);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.pendingSubmission.fieldCount).toBe(0);
  });

  it("returns lastApprovedAt only when there is no pending", async () => {
    const reviewedAt = new Date("2026-04-25T12:00:00Z");
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin(mockChapter));
    vi.mocked(prisma.member.findFirst).mockResolvedValue(mockMember);
    vi.mocked(prisma.profileSubmission.findFirst)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: "sub-0",
        reviewedAt,
        status: "APPROVED",
      } as never);

    const res = await GET(makeRequest(), params);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.pendingSubmission).toBeNull();
    expect(json.lastApprovedAt).toBe(reviewedAt.toISOString());
  });
});
