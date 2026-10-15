import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { createSignedPublicPinCookie, getPublicPinCookieName } from "@/lib/public-pin";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    memberProfile: { findUnique: vi.fn() },
    member: { findMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));
vi.mock("@/lib/profile-access", () => ({ requireProfileAccess: vi.fn() }));
vi.mock("@/lib/profile-preservation", () => ({
  appendProfileRevision: vi.fn(),
  canonicalJsonSha256: vi.fn(() => "payload-hash"),
  submitProfileRevision: vi.fn(),
}));
vi.mock("@/lib/profile-consolidation-route-adapter", () => ({
  resolvePublicProfileAliasWithPrisma: vi.fn(),
  preparePublicProfileAliasMutationConflictWithPrisma: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { requireProfileAccess } from "@/lib/profile-access";
import { appendProfileRevision, submitProfileRevision } from "@/lib/profile-preservation";
import {
  preparePublicProfileAliasMutationConflictWithPrisma,
  resolvePublicProfileAliasWithPrisma,
} from "@/lib/profile-consolidation-route-adapter";
import { GET, POST } from "./route";

const params = { params: Promise.resolve({ token: "legacy-token" }) };
const profile = {
  id: "source-profile", memberId: "source-member", profileToken: "legacy-token",
  member: {
    id: "source-member", chapterId: "source-chapter", email: "member@example.test",
    firstName: "Test", lastName: "Member", company: null, category: null, joinDate: null,
    status: "ACTIVE",
    chapter: { id: "source-chapter", settings: { publicPin: "1234" }, status: "ACTIVE" },
  },
};

function post(body: unknown) {
  return new NextRequest("http://localhost/api/profile/legacy-token", {
    method: "POST", headers: { "content-type": "application/json", cookie: `${getPublicPinCookieName("source-chapter")}=${createSignedPublicPinCookie("source-chapter")}` }, body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.stubEnv("APP_SECRET", "synthetic-k4-only-0123456789abcdef0123456789");
  vi.clearAllMocks();
  vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue(profile as never);
  vi.mocked(prisma.member.findMany).mockResolvedValue([] as never);
  vi.mocked(resolvePublicProfileAliasWithPrisma).mockResolvedValue({ kind: "RETAIN_SOURCE" });
  vi.mocked(requireProfileAccess).mockResolvedValue({ ok: true, required: false } as never);
  vi.mocked(prisma.$transaction).mockImplementation(async (callback: any) => callback({}));
  vi.mocked(submitProfileRevision).mockResolvedValue({
    ok: true, created: true, replayed: false, submission: { id: "submission", revision: 1 },
  } as never);
});

afterEach(() => vi.unstubAllEnvs());

describe("legacy profile-token consolidation alias guard", () => {
  it("redirects an exactly mapped legacy profile GET without disclosing source data", async () => {
    vi.mocked(resolvePublicProfileAliasWithPrisma).mockResolvedValue({
      kind: "CANONICAL_REDIRECT", canonicalUrl: "/profile/canonical/member",
    });

    const response = await GET(new NextRequest("http://localhost/api/profile/legacy-token", { headers: { cookie: `${getPublicPinCookieName("source-chapter")}=${createSignedPublicPinCookie("source-chapter")}` } }), params);

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/profile/canonical/member");
    expect(prisma.member.findMany).not.toHaveBeenCalled();
  });

  it("requires source access, stores an immutable source receipt, and returns canonical 409 for a mapped POST", async () => {
    vi.mocked(resolvePublicProfileAliasWithPrisma).mockResolvedValue({
      kind: "CANONICAL_REDIRECT", canonicalUrl: "/profile/canonical/member",
    });
    vi.mocked(preparePublicProfileAliasMutationConflictWithPrisma).mockResolvedValue({
      kind: "ALIAS_MUTATION_CONFLICT", status: 409, canonicalUrl: "/profile/canonical/member",
      requiresCanonicalOtpReverification: true,
      sourceArchive: {
        chapterId: "source-chapter", memberId: "source-member",
        sourceEvent: "profile_consolidation.alias_mutation_conflict", envelope: {} as never,
      },
    });

    const response = await POST(post({ requestId: "legacy-attempt", arbitrary: "received" }), params);

    expect(response.status).toBe(409);
    expect(requireProfileAccess).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      chapterId: "source-chapter", memberId: "source-member", allowConsumed: true,
    }));
    expect(appendProfileRevision).toHaveBeenCalledWith({}, expect.objectContaining({
      chapterId: "source-chapter", memberId: "source-member",
    }));
    expect(submitProfileRevision).not.toHaveBeenCalled();
  });

  it("does not archive or write when the mapped source grant is absent", async () => {
    vi.mocked(resolvePublicProfileAliasWithPrisma).mockResolvedValue({
      kind: "CANONICAL_REDIRECT", canonicalUrl: "/profile/canonical/member",
    });
    vi.mocked(requireProfileAccess).mockResolvedValue({
      ok: false, response: NextResponse.json({ error: "Profile verification is required" }, { status: 401 }),
    } as never);

    const response = await POST(post({ requestId: "legacy-attempt" }), params);

    expect(response.status).toBe(401);
    expect(preparePublicProfileAliasMutationConflictWithPrisma).not.toHaveBeenCalled();
    expect(appendProfileRevision).not.toHaveBeenCalled();
    expect(submitProfileRevision).not.toHaveBeenCalled();
  });
});
