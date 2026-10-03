import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { mockAuth, mockAuthorize, mockPrisma } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorize: vi.fn(),
  mockPrisma: {
    member: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    rawActivityData: { findFirst: vi.fn() },
    chapter: { findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mockAuthorize }));

import { DELETE, GET, PUT } from "../route";

const CHAPTER_ID = "11111111-1111-4111-8111-111111111111";
const MEMBER_ID = "22222222-2222-4222-8222-222222222222";
const params = { params: Promise.resolve({ chapterId: CHAPTER_ID, id: MEMBER_ID }) };

function allow(capabilities: string[] = ["member.read", "chapter.manage"]) {
  mockAuthorize.mockResolvedValue({
    ok: true,
    actor: { userId: "current-ca", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID, memberId: null, capabilities, permissionRevision: "fixture-live" },
  });
}
function deny(status = 403) {
  mockAuthorize.mockResolvedValue({ ok: false, response: NextResponse.json({ error: status === 401 ? "Unauthorized" : "Forbidden" }, { status }) });
}
function putRequest(body: unknown) {
  return new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members/${MEMBER_ID}`, {
    method: "PUT", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body),
  });
}
function deleteRequest() {
  return new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members/${MEMBER_ID}`, { method: "DELETE" });
}

const existingMember = { id: MEMBER_ID, chapterId: CHAPTER_ID, email: "member@example.test", status: "ACTIVE", droppedAt: null };

describe("member detail authorization and protected deletion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ user: { id: "lt-old-cookie", role: "LT_MEMBER" } });
    allow();
    mockPrisma.member.findFirst.mockResolvedValue({ ...existingMember, monthlyScores: [] });
    mockPrisma.member.findUnique.mockResolvedValue(null);
    mockPrisma.member.update.mockResolvedValue(existingMember);
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_ID, profilePreservationRequired: false });
  });

  it("uses member.read and constrains detail lookup to the selected chapter", async () => {
    const response = await GET(new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members/${MEMBER_ID}`), params);
    expect(response.status).toBe(200);
    expect(mockAuthorize).toHaveBeenCalledWith(expect.anything(), CHAPTER_ID, "member.read");
    expect(mockPrisma.member.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: MEMBER_ID, chapterId: CHAPTER_ID } }));
  });

  it("keeps nested monthly scores and raw activity data in the selected chapter", async () => {
    mockPrisma.member.findFirst.mockResolvedValue({ ...existingMember, monthlyScores: [{ month: "2026-09" }] });
    mockPrisma.rawActivityData.findFirst.mockResolvedValue({ tyfcbValue: 1250 });
    mockPrisma.chapter.findUnique.mockResolvedValue({ membershipFee: 100, currency: "INR" });
    const response = await GET(new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members/${MEMBER_ID}`), params);
    expect(response.status).toBe(200);
    expect(mockPrisma.rawActivityData.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ memberId: MEMBER_ID, chapterId: CHAPTER_ID, reportMonth: "2026-09" }) }));
  });

  it("returns central read denial before looking up a foreign member id", async () => {
    deny();
    const response = await GET(new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members/${MEMBER_ID}`), params);
    expect(response.status).toBe(403);
    expect(mockPrisma.member.findFirst).not.toHaveBeenCalled();
  });

  it("denies a revoked old admin PUT before parsing a malformed body or member lookup", async () => {
    mockAuth.mockResolvedValue({ user: { id: "revoked-ca", role: "CHAPTER_ADMIN" } });
    deny();
    const response = await PUT(putRequest("not-json"), params);
    expect(response.status).toBe(403);
    expect(mockAuthorize).toHaveBeenCalledWith(expect.anything(), CHAPTER_ID, "chapter.manage");
    expect(mockPrisma.member.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.member.update).not.toHaveBeenCalled();
  });

  it("denies an LT account from PUT before member lookup or mutation", async () => {
    deny();
    const response = await PUT(putRequest({ company: "Denied" }), params);
    expect(response.status).toBe(403);
    expect(mockPrisma.member.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.member.update).not.toHaveBeenCalled();
  });

  it("returns 404 for a current CA addressing a foreign member and does not mutate", async () => {
    mockPrisma.member.findFirst.mockResolvedValue(null);
    const response = await PUT(putRequest({ company: "Foreign" }), params);
    expect(response.status).toBe(404);
    expect(mockPrisma.member.update).not.toHaveBeenCalled();
  });

  it("allows a current own-chapter CA PUT after chapter.manage", async () => {
    mockPrisma.member.findFirst.mockResolvedValue(existingMember);
    const response = await PUT(putRequest({ company: "Updated" }), params);
    expect(response.status).toBe(200);
    expect(mockAuthorize).toHaveBeenCalledWith(expect.anything(), CHAPTER_ID, "chapter.manage");
    expect(mockPrisma.member.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: MEMBER_ID }, data: expect.objectContaining({ company: "Updated" }) }));
  });

  it("denies an LT account from DELETE before member lookup or mutation", async () => {
    deny();
    const response = await DELETE(deleteRequest(), params);
    expect(response.status).toBe(403);
    expect(mockPrisma.member.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.member.update).not.toHaveBeenCalled();
  });

  it("returns 404 for a current CA deleting a foreign member without mutation", async () => {
    mockPrisma.member.findFirst.mockResolvedValue(null);
    const response = await DELETE(deleteRequest(), params);
    expect(response.status).toBe(404);
    expect(mockPrisma.member.update).not.toHaveBeenCalled();
  });

  it("allows the inherited protected-member soft inactivation after chapter.manage", async () => {
    mockPrisma.member.findFirst.mockResolvedValue(existingMember);
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_ID, profilePreservationRequired: true });
    const response = await DELETE(deleteRequest(), params);
    expect(response.status).toBe(200);
    expect(mockPrisma.member.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: MEMBER_ID }, data: expect.objectContaining({ status: "INACTIVE" }),
    }));
  });

  it("keeps the existing unprotected soft-delete business behavior after chapter.manage", async () => {
    mockPrisma.member.findFirst.mockResolvedValue(existingMember);
    const response = await DELETE(deleteRequest(), params);
    expect(response.status).toBe(200);
    expect(mockPrisma.member.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: MEMBER_ID }, data: expect.objectContaining({ status: "INACTIVE" }) }));
  });
});
