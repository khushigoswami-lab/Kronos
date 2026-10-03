import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { mockPrisma, mockAuth } = vi.hoisted(() => {
  const mockAuth = vi.fn();
  const mockPrisma = {
    member: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  };
  return { mockPrisma, mockAuth };
});

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: vi.fn() }));

import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { PUT } from "../route";

const CHAPTER_ID = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";
const MEMBER_ID = "11111111-1111-4111-8111-111111111111";

function makeRequest(body: unknown): NextRequest {
  return new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members/${MEMBER_ID}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function makeParams() {
  return { params: Promise.resolve({ chapterId: CHAPTER_ID, id: MEMBER_ID }) };
}

function mockSession() {
  mockAuth.mockResolvedValue({
    user: { id: "u1", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID },
  });
}

describe("PUT /api/chapters/[chapterId]/members/[id] — drop-off fields", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSession();
    vi.mocked(authorizeChapterAction).mockResolvedValue({
      ok: true,
      actor: {
        userId: "u1", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID,
        memberId: null, capabilities: ["chapter.manage"], permissionRevision: "test",
      },
    });
    mockPrisma.member.findFirst.mockResolvedValue({
      id: MEMBER_ID,
      chapterId: CHAPTER_ID,
      email: "m@x.com",
      status: "ACTIVE",
      droppedAt: null,
    });
    mockPrisma.member.update.mockResolvedValue({ id: MEMBER_ID });
  });

  it("sets droppedAt when transitioning a member to INACTIVE", async () => {
    const response = await PUT(makeRequest({ status: "INACTIVE" }), makeParams());
    expect(response.status).toBe(200);
    const update = mockPrisma.member.update.mock.calls[0][0];
    expect(update.data.status).toBe("INACTIVE");
    expect(update.data.droppedAt).toBeInstanceOf(Date);
  });

  it("clears droppedAt when re-activating a dropped member", async () => {
    mockPrisma.member.findFirst.mockResolvedValue({
      id: MEMBER_ID,
      chapterId: CHAPTER_ID,
      email: "m@x.com",
      status: "INACTIVE",
      droppedAt: new Date("2026-01-15"),
    });
    const response = await PUT(makeRequest({ status: "ACTIVE" }), makeParams());
    expect(response.status).toBe(200);
    const update = mockPrisma.member.update.mock.calls[0][0];
    expect(update.data.status).toBe("ACTIVE");
    expect(update.data.droppedAt).toBeNull();
  });

  it("persists connectedByMemberId when the referrer is in the same chapter", async () => {
    mockPrisma.member.findFirst
      .mockResolvedValueOnce({
        id: MEMBER_ID,
        chapterId: CHAPTER_ID,
        email: "m@x.com",
        status: "ACTIVE",
        droppedAt: null,
      })
      .mockResolvedValueOnce({ id: "referrer-1" });
    const response = await PUT(
      makeRequest({ connectedByMemberId: "referrer-1" }),
      makeParams(),
    );
    expect(response.status).toBe(200);
    const update = mockPrisma.member.update.mock.calls[0][0];
    expect(update.data.connectedByMemberId).toBe("referrer-1");
  });

  it("rejects a connected-by member from another chapter", async () => {
    mockPrisma.member.findFirst
      .mockResolvedValueOnce({
        id: MEMBER_ID,
        chapterId: CHAPTER_ID,
        email: "m@x.com",
        status: "ACTIVE",
        droppedAt: null,
      })
      .mockResolvedValueOnce(null);
    const response = await PUT(
      makeRequest({ connectedByMemberId: "outsider-1" }),
      makeParams(),
    );
    expect(response.status).toBe(400);
    expect(mockPrisma.member.update).not.toHaveBeenCalled();
  });

  it("rejects a member being connected by themselves", async () => {
    const response = await PUT(
      makeRequest({ connectedByMemberId: MEMBER_ID }),
      makeParams(),
    );
    expect(response.status).toBe(400);
    expect(mockPrisma.member.update).not.toHaveBeenCalled();
  });

  it("allows clearing connectedByMemberId with null", async () => {
    const response = await PUT(makeRequest({ connectedByMemberId: null }), makeParams());
    expect(response.status).toBe(200);
    const update = mockPrisma.member.update.mock.calls[0][0];
    expect(update.data.connectedByMemberId).toBeNull();
  });
});
