// Unit tests for Power Team API routes.
//
// These tests use vi.mock to isolate from the real DB and auth system.
// They test: GET list, POST add (201 + 409 duplicate), DELETE (204 + 404),
// and auth guard (401 for unauthenticated).

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import type { Session } from "next-auth";

const { mockAuthorize } = vi.hoisted(() => ({ mockAuthorize: vi.fn() }));

// ── Mocks (hoisted before imports that reference them) ───────────────────────

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: vi.fn(),
    member: { findMany: vi.fn() },
    seatingPowerTeamMember: {
      findMany: vi.fn(),
      create: vi.fn(),
      delete: vi.fn(),
    },
  },
}));

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/chapter-api-access", () => ({
  userMayAccessChapterRoute: vi.fn(async (user, chapterId) =>
    user?.role === "SUPER_ADMIN" || user?.chapterId === chapterId),
}));

vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorize,
}));
vi.mock("@/lib/authorization/member-ownership", () => ({
  ChapterMemberNotFoundError: class ChapterMemberNotFoundError extends Error {},
  requireActiveChapterMembers: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { GET, POST } from "../route";
import { DELETE } from "../[memberId]/route";

// ── Helpers ──────────────────────────────────────────────────────────────────

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MEMBER_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ENTRY_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

function adminSession(chapterId = CHAPTER_ID): Session {
  return {
    user: {
      id: "user-1",
      role: "CHAPTER_ADMIN",
      chapterId,
      email: "test@test.com",
      firstName: "Test",
      lastName: "User",
      planKeys: ["ppt"],
    },
    expires: "2099-01-01",
  } as unknown as Session;
}

function makeRequest(
  method: string,
  url: string,
  body?: unknown
): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { "content-type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

const mockPowerTeamEntry = {
  id: ENTRY_ID,
  chapterId: CHAPTER_ID,
  memberId: MEMBER_ID,
  createdAt: new Date("2026-06-19T00:00:00Z"),
  member: { id: MEMBER_ID, firstName: "Alice", lastName: "Smith" },
};

beforeEach(() => {
  (prisma.$transaction as unknown as ReturnType<typeof vi.fn>).mockImplementation(
    async (run: (tx: typeof prisma) => unknown) => run(prisma),
  );
  mockAuthorize.mockImplementation(async (session, chapterId) => {
    if (!session?.user) {
      return { ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) };
    }
    if (session.user.role !== "SUPER_ADMIN" && session.user.chapterId !== chapterId) {
      return { ok: false, response: Response.json({ error: "Forbidden" }, { status: 403 }) };
    }
    return { ok: true, actor: { userId: session.user.id, chapterId } };
  });
});

// ── GET tests ─────────────────────────────────────────────────────────────────

describe("GET /api/chapters/:chapterId/seating/power-team", () => {
  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(auth as any).mockResolvedValue(adminSession());
  });

  it("returns 200 with power team members array", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingPowerTeamMember.findMany as any).mockResolvedValue([mockPowerTeamEntry]);

    const req = makeRequest("GET", `http://localhost/api/chapters/${CHAPTER_ID}/seating/power-team`);
    const res = await GET(req, { params: Promise.resolve({ chapterId: CHAPTER_ID }) });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data).toHaveLength(1);
    expect(json.data[0].member.firstName).toBe("Alice");
  });

  it("returns 200 with empty array when no power team members", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingPowerTeamMember.findMany as any).mockResolvedValue([]);

    const req = makeRequest("GET", `http://localhost/api/chapters/${CHAPTER_ID}/seating/power-team`);
    const res = await GET(req, { params: Promise.resolve({ chapterId: CHAPTER_ID }) });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data).toHaveLength(0);
  });

  it("returns 401 when not authenticated", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(auth as any).mockResolvedValue(null);

    const req = makeRequest("GET", `http://localhost/api/chapters/${CHAPTER_ID}/seating/power-team`);
    const res = await GET(req, { params: Promise.resolve({ chapterId: CHAPTER_ID }) });

    expect(res.status).toBe(401);
  });

  it("returns 403 when chapter does not match session", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(auth as any).mockResolvedValue(adminSession("other-chapter-id"));

    const req = makeRequest("GET", `http://localhost/api/chapters/${CHAPTER_ID}/seating/power-team`);
    const res = await GET(req, { params: Promise.resolve({ chapterId: CHAPTER_ID }) });

    expect(res.status).toBe(403);
  });
});

// ── POST tests ────────────────────────────────────────────────────────────────

describe("POST /api/chapters/:chapterId/seating/power-team", () => {
  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(auth as any).mockResolvedValue(adminSession());
  });

  it("returns 201 with created entry when member is added", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingPowerTeamMember.create as any).mockResolvedValue(mockPowerTeamEntry);

    const req = makeRequest(
      "POST",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating/power-team`,
      { memberId: MEMBER_ID }
    );
    const res = await POST(req, { params: Promise.resolve({ chapterId: CHAPTER_ID }) });
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.data.memberId).toBe(MEMBER_ID);
    expect(json.data.member.firstName).toBe("Alice");
  });

  it("returns 409 when member is already in power team (P2002)", async () => {
    const prismaError = Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingPowerTeamMember.create as any).mockRejectedValue(prismaError);

    const req = makeRequest(
      "POST",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating/power-team`,
      { memberId: MEMBER_ID }
    );
    const res = await POST(req, { params: Promise.resolve({ chapterId: CHAPTER_ID }) });
    const json = await res.json();

    expect(res.status).toBe(409);
    expect(json.error).toMatch(/already in the power team/i);
  });

  it("returns 400 on invalid body (memberId not a UUID)", async () => {
    const req = makeRequest(
      "POST",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating/power-team`,
      { memberId: "not-a-uuid" }
    );
    const res = await POST(req, { params: Promise.resolve({ chapterId: CHAPTER_ID }) });

    expect(res.status).toBe(400);
  });

  it("returns 401 when not authenticated", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(auth as any).mockResolvedValue(null);

    const req = makeRequest(
      "POST",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating/power-team`,
      { memberId: MEMBER_ID }
    );
    const res = await POST(req, { params: Promise.resolve({ chapterId: CHAPTER_ID }) });

    expect(res.status).toBe(401);
  });
});

// ── DELETE tests ──────────────────────────────────────────────────────────────

describe("DELETE /api/chapters/:chapterId/seating/power-team/:memberId", () => {
  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(auth as any).mockResolvedValue(adminSession());
  });

  it("returns 204 on successful removal", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingPowerTeamMember.delete as any).mockResolvedValue(mockPowerTeamEntry);

    const req = makeRequest(
      "DELETE",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating/power-team/${MEMBER_ID}`
    );
    const res = await DELETE(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID, memberId: MEMBER_ID }),
    });

    expect(res.status).toBe(204);
  });

  it("returns 404 when member not in power team (P2025)", async () => {
    const prismaError = Object.assign(new Error("Record not found"), { code: "P2025" });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingPowerTeamMember.delete as any).mockRejectedValue(prismaError);

    const req = makeRequest(
      "DELETE",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating/power-team/${MEMBER_ID}`
    );
    const res = await DELETE(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID, memberId: MEMBER_ID }),
    });

    expect(res.status).toBe(404);
  });

  it("returns 401 when not authenticated", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(auth as any).mockResolvedValue(null);

    const req = makeRequest(
      "DELETE",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating/power-team/${MEMBER_ID}`
    );
    const res = await DELETE(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID, memberId: MEMBER_ID }),
    });

    expect(res.status).toBe(401);
  });
});
