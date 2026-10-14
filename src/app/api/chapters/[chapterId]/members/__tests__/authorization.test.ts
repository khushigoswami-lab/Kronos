import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { mockAuth, mockAuthorize, mockPrisma } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorize: vi.fn(),
  mockPrisma: {
    $executeRaw: vi.fn().mockResolvedValue(0),
    $transaction: vi.fn(),
    chapter: { findUnique: vi.fn() },
    member: { findMany: vi.fn(), count: vi.fn(), findUnique: vi.fn(), create: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mockAuthorize }));

import { GET, POST } from "../route";

const CHAPTER_ID = "11111111-1111-4111-8111-111111111111";
const params = { params: Promise.resolve({ chapterId: CHAPTER_ID }) };
const createBody = {
  firstName: "Owned", lastName: "Admin", email: "owned@example.test",
  company: "Fixture", category: "Testing", joinDate: "2026-10-03",
};

function allow(capabilities: string[] = ["member.read", "chapter.manage"]) {
  mockAuthorize.mockResolvedValue({
    ok: true,
    actor: {
      userId: "current-ca", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID,
      memberId: null, capabilities, permissionRevision: "fixture-live",
    },
  });
}

function deny(status = 403) {
  mockAuthorize.mockResolvedValue({
    ok: false,
    response: NextResponse.json({ error: status === 401 ? "Unauthorized" : "Forbidden" }, { status }),
  });
}

describe("member list and creation authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(async (apply: (tx: typeof mockPrisma) => Promise<unknown>) => apply(mockPrisma));
    mockAuth.mockResolvedValue({ user: { id: "lt-old-cookie", role: "LT_MEMBER" } });
    allow();
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_ID });
    mockPrisma.member.findMany.mockResolvedValue([]);
    mockPrisma.member.count.mockResolvedValue(0);
    mockPrisma.member.findUnique.mockResolvedValue(null);
    mockPrisma.member.create.mockResolvedValue({ id: "member-created", chapterId: CHAPTER_ID });
  });

  it("keeps the established unlinked active LT own-chapter list read through member.read", async () => {
    const response = await GET(new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members`), params);
    expect(response.status).toBe(200);
    expect(mockAuthorize).toHaveBeenCalledWith(expect.anything(), CHAPTER_ID, "member.read");
  });

  it("returns the central foreign or revoked read denial before member or chapter reads", async () => {
    deny();
    const response = await GET(new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members`), params);
    expect(response.status).toBe(403);
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.member.findMany).not.toHaveBeenCalled();
  });

  it("rejects a revoked old admin session before parsing a malformed POST body or querying", async () => {
    mockAuth.mockResolvedValue({ user: { id: "revoked-ca", role: "CHAPTER_ADMIN" } });
    deny();
    const response = await POST(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members`, {
        method: "POST", headers: { "content-type": "application/json" }, body: "not-json",
      }),
      params,
    );
    expect(response.status).toBe(403);
    expect(mockAuthorize).toHaveBeenCalledWith(expect.anything(), CHAPTER_ID, "chapter.manage");
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.member.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.member.create).not.toHaveBeenCalled();
  });

  it("denies an LT account with stale broad-access claims before POST reads or creates", async () => {
    deny();
    const response = await POST(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(createBody),
      }),
      params,
    );
    expect(response.status).toBe(403);
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.member.create).not.toHaveBeenCalled();
  });

  it("allows a current own-chapter CA to create a member only after chapter.manage", async () => {
    const response = await POST(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(createBody),
      }),
      params,
    );
    expect(response.status).toBe(201);
    expect(mockAuthorize).toHaveBeenCalledWith(expect.anything(), CHAPTER_ID, "chapter.manage");
    expect(mockPrisma.member.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ chapterId: CHAPTER_ID, email: createBody.email }),
    }));
  });
});