import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { memberProfile: { findFirst: vi.fn() } } }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: vi.fn() }));
vi.mock("@/lib/profile-consolidation", () => ({
  createProfileConsolidationRepository: vi.fn(),
  readCanonicalProfileConsolidationContext: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { readCanonicalProfileConsolidationContext } from "@/lib/profile-consolidation";
import { GET } from "./route";

const params = { params: Promise.resolve({ chapterId: "canonical-chapter", profileId: "canonical-profile" }) };
const request = new NextRequest("http://localhost/api/chapters/canonical-chapter/profiles/canonical-profile/history");

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(authorizeChapterAction).mockResolvedValue({ ok: true, actor: { userId: "admin" } } as never);
  vi.mocked(prisma.memberProfile.findFirst).mockResolvedValue({ id: "canonical-profile", memberId: "canonical-member" } as never);
  vi.mocked(readCanonicalProfileConsolidationContext).mockResolvedValue({ kind: "NO_ALIAS" } as never);
});

describe("GET canonical profile consolidation history", () => {
  it("requires current canonical member.read before it looks up the profile", async () => {
    vi.mocked(authorizeChapterAction).mockResolvedValue({
      ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    } as never);
    const response = await GET(request, params);
    expect(response.status).toBe(403);
    expect(prisma.memberProfile.findFirst).not.toHaveBeenCalled();
  });

  it("keeps a foreign nested profile at 404 before any source history read", async () => {
    vi.mocked(prisma.memberProfile.findFirst).mockResolvedValue(null);
    const response = await GET(request, params);
    expect(response.status).toBe(404);
    expect(readCanonicalProfileConsolidationContext).not.toHaveBeenCalled();
  });

  it("returns only reviewed source-history metadata, never payloads, drafts, or media refs", async () => {
    vi.mocked(readCanonicalProfileConsolidationContext).mockResolvedValue({
      kind: "CONSOLIDATION_CONTEXT",
      canonicalUrl: "/profile/kronos/canonical-member",
      draftChoice: "BOTH_RETAINED",
      sourceHistory: [{
        id: "snapshot", chapterId: "source", memberId: "source-member", source: "preservation_v1:submission.submit",
        triggeredAt: new Date("2026-10-03T00:00:00.000Z"), submissionId: "source-submission",
        snapshotJson: {
          schemaVersion: 1, entityKind: "PROFILE", entityId: "source-profile", revision: 4, requestId: "opaque-request",
          payload: { privateValue: "must-not-leak" }, canonicalJsonSha256: "a".repeat(64),
          mediaRefs: [{ url: "/uploads/private.jpg", bytes: 1, sha256: "b".repeat(64) }],
        },
      }],
      sourceDraft: { id: "source-draft", memberId: "source-member", revision: 2, state: "EDITING", draftData: { privateValue: "must-not-leak" } },
      canonicalDraft: { id: "canonical-draft", memberId: "canonical-member", revision: 3, state: "EDITING", draftData: { privateValue: "must-not-leak" } },
    } as never);

    const response = await GET(request, params);
    const body = await response.json();
    const text = JSON.stringify(body);

    expect(response.status).toBe(200);
    expect(body).toEqual(expect.objectContaining({ data: expect.objectContaining({
      consolidated: true, draftChoice: "BOTH_RETAINED", sourceDraft: { revision: 2, state: "EDITING" },
      canonicalDraft: { revision: 3, state: "EDITING" },
    }) }));
    expect(text).not.toContain("must-not-leak");
    expect(text).not.toContain("private.jpg");
    expect(text).not.toContain("opaque-request");
  });

  it("returns an integrity conflict rather than partially exposing mismatched source records", async () => {
    vi.mocked(readCanonicalProfileConsolidationContext).mockResolvedValue({ kind: "CONSOLIDATION_INTEGRITY_FAILURE" } as never);
    expect((await GET(request, params)).status).toBe(409);
  });
});
