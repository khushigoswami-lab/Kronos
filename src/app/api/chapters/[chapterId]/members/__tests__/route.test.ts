// Unit tests for members LIST API — focuses on the limit-cap fix:
//   • limit=200 must be accepted (was broken: cap was 100, triggering 500)
//   • limit=201 must return 400 (not 500) now that GET has ZodError guard

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import type { Session } from "next-auth";

// ── Mocks ────────────────────────────────────────────────────────────────────

vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: { findUnique: vi.fn() },
    member: { findMany: vi.fn(), count: vi.fn() },
    importBatch: { findFirst: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { GET } from "../route";

// ── Constants ─────────────────────────────────────────────────────────────────

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function adminSession(): Session {
  return {
    user: {
      id: "user-1",
      role: "CHAPTER_ADMIN",
      chapterId: CHAPTER_ID,
      email: "test@test.com",
      firstName: "Test",
      lastName: "User",
    },
    expires: "2099-01-01",
  } as unknown as Session;
}

function makeRequest(url: string): NextRequest {
  return new NextRequest(url, { method: "GET" });
}

const mockChapter = { id: CHAPTER_ID, name: "Kronos Test Chapter" };
const mockMembers = [
  { id: "m1", firstName: "Alice", lastName: "Smith", status: "ACTIVE" },
];

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("GET /api/chapters/:chapterId/members — limit cap", () => {
  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    vi.mocked(authorizeChapterAction).mockResolvedValue({
      ok: true,
      actor: {
        userId: "user-1",
        role: "CHAPTER_ADMIN",
        chapterId: CHAPTER_ID,
        memberId: null,
        capabilities: ["member.read"],
        permissionRevision: "test",
      },
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue(mockChapter as any);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.member.findMany).mockResolvedValue(mockMembers as any);
    vi.mocked(prisma.member.count).mockResolvedValue(1);
  });

  it("limit=200 returns 200 with members", async () => {
    const req = makeRequest(
      `http://localhost/api/chapters/${CHAPTER_ID}/members?limit=200&status=ACTIVE`
    );
    const res = await GET(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toHaveProperty("data");
    expect(Array.isArray(json.data)).toBe(true);
    expect(json.pagination.limit).toBe(200);
  });

  it("limit=201 returns 400 not 500", async () => {
    const req = makeRequest(
      `http://localhost/api/chapters/${CHAPTER_ID}/members?limit=201`
    );
    const res = await GET(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("Validation error");
  });

  it("keeps informational spelling hints separate from unresolved identities across report sources", async () => {
    vi.mocked(prisma.importBatch.findFirst)
      .mockResolvedValueOnce({ errors: [
        { kind: "BNI_NAME_REVIEW", name: "Duplicate Name", suggestions: [{ memberName: "Duplicate Name" }] },
        { kind: "BNI_NAME_SPELLING_HINT", name: "John Patell", memberId: "created-id", suggestions: [{ memberName: "John Patel" }] },
      ] } as never)
      .mockResolvedValueOnce({ errors: [
        { kind: "BNI_NAME_SPELLING_HINT", name: "John Patell", memberId: "created-id", suggestions: [{ memberName: "John Patel" }] },
        { kind: "UNKNOWN", name: "Ignore" },
      ] } as never);
    const response = await GET(makeRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members?bniReview=1`),
      { params: Promise.resolve({ chapterId: CHAPTER_ID }) });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      review: [{ name: "Duplicate Name", candidates: ["Duplicate Name"] }],
      spellingHints: [{ name: "John Patell", memberId: "created-id", candidates: ["John Patel"] }],
    });
  });
});
