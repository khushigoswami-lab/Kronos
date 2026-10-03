import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { mockAuth, mockAuthorize, mockPrisma } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorize: vi.fn(),
  mockPrisma: {
    member: { findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn() },
    memberConnection: { findMany: vi.fn(), deleteMany: vi.fn(), createMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mockAuthorize }));

import { GET, PUT } from "../route";

const CHAPTER_ID = "11111111-1111-4111-8111-111111111111";
const MEMBER_ID = "22222222-2222-4222-8222-222222222222";
const params = { params: Promise.resolve({ chapterId: CHAPTER_ID, id: MEMBER_ID }) };

function allow(capabilities: string[] = ["member.read", "chapter.manage"]) {
  mockAuthorize.mockResolvedValue({ ok: true, actor: { userId: "current-ca", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID, memberId: null, capabilities, permissionRevision: "fixture-live" } });
}
function deny(status = 403) {
  mockAuthorize.mockResolvedValue({ ok: false, response: NextResponse.json({ error: status === 401 ? "Unauthorized" : "Forbidden" }, { status }) });
}
function putRequest(body: unknown) {
  return new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members/${MEMBER_ID}/connections`, {
    method: "PUT", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("member connection authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ user: { id: "lt-old-cookie", role: "LT_MEMBER" } });
    allow();
    mockPrisma.member.findFirst.mockResolvedValue({ id: MEMBER_ID });
    mockPrisma.memberConnection.findMany.mockResolvedValue([]);
    mockPrisma.member.findMany.mockResolvedValue([]);
    mockPrisma.member.count.mockResolvedValue(0);
    mockPrisma.memberConnection.deleteMany.mockResolvedValue({ count: 0 });
    mockPrisma.memberConnection.createMany.mockResolvedValue({ count: 0 });
    mockPrisma.$transaction.mockImplementation(async (fn: (tx: typeof mockPrisma) => unknown) => fn(mockPrisma));
  });

  it("uses member.read before returning same-chapter connections", async () => {
    const response = await GET(new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members/${MEMBER_ID}/connections`), params);
    expect(response.status).toBe(200);
    expect(mockAuthorize).toHaveBeenCalledWith(expect.anything(), CHAPTER_ID, "member.read");
  });

  it("filters historical connection targets to the selected chapter", async () => {
    const response = await GET(new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members/${MEMBER_ID}/connections`), params);
    expect(response.status).toBe(200);
    expect(mockPrisma.memberConnection.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { fromMemberId: MEMBER_ID, toMember: { chapterId: CHAPTER_ID } } }));
  });

  it("returns central read denial before querying the connection graph", async () => {
    deny();
    const response = await GET(new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members/${MEMBER_ID}/connections`), params);
    expect(response.status).toBe(403);
    expect(mockPrisma.member.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.memberConnection.findMany).not.toHaveBeenCalled();
  });

  it("denies a revoked old admin PUT before parsing malformed JSON or touching connections", async () => {
    mockAuth.mockResolvedValue({ user: { id: "revoked-ca", role: "CHAPTER_ADMIN" } });
    deny();
    const response = await PUT(putRequest("not-json"), params);
    expect(response.status).toBe(403);
    expect(mockAuthorize).toHaveBeenCalledWith(expect.anything(), CHAPTER_ID, "chapter.manage");
    expect(mockPrisma.member.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.memberConnection.deleteMany).not.toHaveBeenCalled();
  });

  it("denies an LT account from replacing connections before member lookup or mutation", async () => {
    deny();
    const response = await PUT(putRequest({ connectedMemberIds: [] }), params);
    expect(response.status).toBe(403);
    expect(mockPrisma.member.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.memberConnection.deleteMany).not.toHaveBeenCalled();
  });

  it("returns 404 for a current CA addressing a foreign member and does not rewrite connections", async () => {
    mockPrisma.member.findFirst.mockResolvedValue(null);
    const response = await PUT(putRequest({ connectedMemberIds: [] }), params);
    expect(response.status).toBe(404);
    expect(mockPrisma.memberConnection.deleteMany).not.toHaveBeenCalled();
  });

  it("allows a current own-chapter CA to replace an empty connection set after chapter.manage", async () => {
    const response = await PUT(putRequest({ connectedMemberIds: [] }), params);
    expect(response.status).toBe(200);
    expect(mockAuthorize).toHaveBeenCalledWith(expect.anything(), CHAPTER_ID, "chapter.manage");
    expect(mockPrisma.$transaction).toHaveBeenCalledOnce();
    expect(mockPrisma.memberConnection.deleteMany).toHaveBeenCalledWith({ where: { fromMemberId: MEMBER_ID } });
  });
});