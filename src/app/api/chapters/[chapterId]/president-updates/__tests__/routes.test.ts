import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { mockPrisma, mockAuth, mockAuthorizeChapterAction } = vi.hoisted(() => {
  const mockAuth = vi.fn();
  const mockAuthorizeChapterAction = vi.fn();
  const mockPrisma = {
    user: { findUnique: vi.fn() },
    presidentUpdateProposal: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    presidentTodo: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      findUnique: vi.fn(),
    },
    meetingScript: {
      create: vi.fn(),
      update: vi.fn(),
      findUnique: vi.fn(),
    },
    $transaction: vi.fn(),
  };
  return { mockPrisma, mockAuth, mockAuthorizeChapterAction };
});

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorizeChapterAction,
}));

import { GET, POST } from "../route";
import { PATCH } from "../[proposalId]/route";

const CHAPTER_ID = "chapter-1";
const PROPOSAL_ID = "prop-1";
const MOCK_TX = {
  ...mockPrisma,
};

function makeParams(chapterId = CHAPTER_ID) {
  return { params: Promise.resolve({ chapterId }) };
}

function makeProposalParams(chapterId = CHAPTER_ID, proposalId = PROPOSAL_ID) {
  return { params: Promise.resolve({ chapterId, proposalId }) };
}

function makeRequest(url: string, method = "GET", body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

/** User with the showrunner designation (can manage, cannot approve). */
function mockShowrunnerSession() {
  mockAuth.mockResolvedValue({
    user: { id: "u-showrunner", role: "LT_MEMBER", chapterId: CHAPTER_ID },
  });
  mockPrisma.user.findUnique.mockImplementation(async () => ({
    memberId: "m1",
    member: { designations: [{ roleDefinition: { slug: "showrunner" } }] },
  }));
  mockMeetingBuildAuthorization({
    userId: "live-showrunner",
    role: "LT_MEMBER",
    memberId: "m1",
    capabilities: ["meeting.build.read", "meeting.build.edit"],
    isPresident: false,
  });
}

/** User with the president designation (can approve, cannot manage). */
function mockPresidentSession() {
  mockAuth.mockResolvedValue({
    user: { id: "u-president", role: "LT_MEMBER", chapterId: CHAPTER_ID },
  });
  mockPrisma.user.findUnique.mockImplementation(async () => ({
    memberId: "m2",
    member: { designations: [{ roleDefinition: { slug: "president" } }] },
  }));
  mockMeetingBuildAuthorization({
    userId: "live-president",
    role: "LT_MEMBER",
    memberId: "m2",
    capabilities: ["meeting.build.read"],
    isPresident: true,
  });
}

function mockPlainMemberSession() {
  mockAuth.mockResolvedValue({
    user: { id: "u3", role: "LT_MEMBER", chapterId: CHAPTER_ID },
  });
  mockPrisma.user.findUnique.mockImplementation(async () => ({
    memberId: "m3",
    member: { designations: [] },
  }));
  mockMeetingBuildAuthorization({
    userId: "live-plain",
    role: "LT_MEMBER",
    memberId: "m3",
    capabilities: ["meeting.build.read"],
    isPresident: false,
  });
}

function mockMeetingBuildAuthorization(actor: {
  userId: string;
  role: string;
  memberId: string | null;
  capabilities: string[];
  isPresident: boolean;
}) {
  mockAuthorizeChapterAction.mockImplementation(
    async (_session: unknown, _chapterId: string, capability: string) => {
      if (!actor.capabilities.includes(capability)) {
        return {
          ok: false,
          response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
        };
      }
      return {
        ok: true,
        actor: {
          ...actor,
          chapterId: CHAPTER_ID,
          permissionRevision: "live-revision",
        },
      };
    },
  );
}

const proposalRow = {
  id: PROPOSAL_ID,
  targetType: "PRESIDENT_TODO",
  targetId: null,
  title: "Add follow-up call",
  description: null,
  suggestedChanges: { action: "create", title: "Follow up call" },
  status: "PENDING",
  submittedBy: "u-showrunner",
  submittedAt: new Date(),
  reviewedBy: null,
  reviewedAt: null,
  reviewNote: null,
};

describe("president-updates routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockShowrunnerSession();
  });

  it("GET lists proposals for a showrunner", async () => {
    mockPrisma.presidentUpdateProposal.findMany.mockResolvedValue([proposalRow]);
    const res = await GET(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/president-updates`),
      makeParams(),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data).toHaveLength(1);
    expect(json.data[0].status).toBe("PENDING");
    expect(json.canManage).toBe(true);
    expect(mockAuthorizeChapterAction).toHaveBeenCalledWith(
      expect.anything(),
      CHAPTER_ID,
      "meeting.build.read",
    );
  });

  it("GET returns 403 for plain members (coordination is showrunner ↔ president)", async () => {
    mockPlainMemberSession();
    const res = await GET(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/president-updates`),
      makeParams(),
    );
    expect(res.status).toBe(403);
  });

  it("POST submits a create proposal (showrunner only)", async () => {
    mockPrisma.presidentUpdateProposal.create.mockResolvedValue(proposalRow);
    const res = await POST(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/president-updates`, "POST", {
        targetType: "PRESIDENT_TODO",
        title: "Add follow-up call",
        suggestedChanges: { action: "create", title: "Follow up call" },
      }),
      makeParams(),
    );
    expect(res.status).toBe(201);
    expect(mockPrisma.presidentUpdateProposal.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          chapterId: CHAPTER_ID,
          targetType: "PRESIDENT_TODO",
          submittedBy: "live-showrunner",
        }),
      }),
    );
  });

  it("POST rejects create proposals carrying a targetId", async () => {
    const res = await POST(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/president-updates`, "POST", {
        targetType: "PRESIDENT_TODO",
        targetId: "t1",
        title: "X",
        suggestedChanges: { action: "create", title: "Y" },
      }),
      makeParams(),
    );
    expect(res.status).toBe(400);
    expect(mockPrisma.presidentUpdateProposal.create).not.toHaveBeenCalled();
  });

  it("POST returns 403 for the president (no manage power)", async () => {
    mockPresidentSession();
    const res = await POST(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/president-updates`, "POST", {
        targetType: "PRESIDENT_TODO",
        title: "X",
        suggestedChanges: { action: "create", title: "Y" },
      }),
      makeParams(),
    );
    expect(res.status).toBe(403);
    expect(mockPrisma.presidentUpdateProposal.create).not.toHaveBeenCalled();
  });

  it("PATCH approves a proposal and applies the change in one transaction", async () => {
    mockPresidentSession();
    mockPrisma.presidentUpdateProposal.findFirst.mockResolvedValue({
      id: PROPOSAL_ID,
      status: "PENDING",
      targetType: "PRESIDENT_TODO",
      targetId: null,
      suggestedChanges: { action: "create", title: "Follow up call" },
    });
    mockPrisma.$transaction = vi
      .fn()
      .mockImplementation(async (fn: (tx: typeof MOCK_TX) => Promise<unknown>) => {
        mockPrisma.presidentTodo.findFirst.mockResolvedValue({ displayOrder: 2 });
        mockPrisma.presidentTodo.create.mockResolvedValue({ id: "new-todo" });
        mockPrisma.presidentUpdateProposal.update.mockResolvedValue({
          ...proposalRow,
          status: "APPROVED",
          reviewedBy: "u-president",
          reviewedAt: new Date(),
        });
        return fn(MOCK_TX);
      });

    const res = await PATCH(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/president-updates/${PROPOSAL_ID}`, "PATCH", {
        status: "APPROVED",
        reviewNote: "Looks good",
      }),
      makeProposalParams(),
    );
    expect(res.status).toBe(200);
    expect(mockPrisma.$transaction).toHaveBeenCalled();
    expect(mockPrisma.presidentTodo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ chapterId: CHAPTER_ID, title: "Follow up call" }),
      }),
    );
    expect(mockPrisma.presidentUpdateProposal.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ reviewedBy: "live-president" }),
      }),
    );
  });

  it("PATCH rejection leaves the target untouched", async () => {
    mockPresidentSession();
    mockPrisma.presidentUpdateProposal.findFirst.mockResolvedValue({
      id: PROPOSAL_ID,
      status: "PENDING",
      targetType: "PRESIDENT_TODO",
      targetId: null,
      suggestedChanges: { action: "create", title: "Follow up call" },
    });
    mockPrisma.presidentUpdateProposal.update.mockResolvedValue({
      ...proposalRow,
      status: "REJECTED",
      reviewedBy: "u-president",
      reviewedAt: new Date(),
    });

    const res = await PATCH(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/president-updates/${PROPOSAL_ID}`, "PATCH", {
        status: "REJECTED",
      }),
      makeProposalParams(),
    );
    expect(res.status).toBe(200);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    expect(mockPrisma.presidentTodo.create).not.toHaveBeenCalled();
  });

  it("PATCH returns 403 for a showrunner (cannot approve)", async () => {
    const res = await PATCH(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/president-updates/${PROPOSAL_ID}`, "PATCH", {
        status: "APPROVED",
      }),
      makeProposalParams(),
    );
    expect(res.status).toBe(403);
    expect(mockAuthorizeChapterAction).toHaveBeenCalledWith(
      expect.anything(),
      CHAPTER_ID,
      "meeting.build.read",
    );
    expect(mockPrisma.presidentUpdateProposal.findFirst).not.toHaveBeenCalled();
  });

  it("POST returns the central denial before validation or a proposal write", async () => {
    mockAuthorizeChapterAction.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const res = await POST(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/president-updates`, "POST", {
        targetType: "PRESIDENT_TODO",
        title: "X",
        suggestedChanges: { action: "create", title: "Y" },
      }),
      makeParams(),
    );

    expect(res.status).toBe(403);
    expect(mockPrisma.presidentUpdateProposal.create).not.toHaveBeenCalled();
  });

  it("PATCH rejects a known foreign approval target before target or proposal writes", async () => {
    mockPresidentSession();
    mockPrisma.presidentUpdateProposal.findFirst.mockResolvedValue({
      id: PROPOSAL_ID,
      status: "PENDING",
      targetType: "PRESIDENT_TODO",
      targetId: "foreign-todo",
      suggestedChanges: { action: "update", title: "Wrong chapter" },
    });
    mockPrisma.$transaction.mockImplementation(async (fn: (tx: typeof MOCK_TX) => Promise<unknown>) => {
      mockPrisma.presidentTodo.findUnique.mockResolvedValue({ chapterId: "chapter-other" });
      return fn(MOCK_TX);
    });

    const res = await PATCH(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/president-updates/${PROPOSAL_ID}`, "PATCH", {
        status: "APPROVED",
      }),
      makeProposalParams(),
    );

    expect(res.status).toBe(404);
    expect(mockPrisma.presidentTodo.update).not.toHaveBeenCalled();
    expect(mockPrisma.presidentUpdateProposal.update).not.toHaveBeenCalled();
  });

  it("PATCH returns 409 for already-reviewed proposals", async () => {
    mockPresidentSession();
    mockPrisma.presidentUpdateProposal.findFirst.mockResolvedValue({
      id: PROPOSAL_ID,
      status: "APPROVED",
      targetType: "PRESIDENT_TODO",
      targetId: null,
      suggestedChanges: { action: "create", title: "Y" },
    });
    const res = await PATCH(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/president-updates/${PROPOSAL_ID}`, "PATCH", {
        status: "APPROVED",
      }),
      makeProposalParams(),
    );
    expect(res.status).toBe(409);
  });
});
