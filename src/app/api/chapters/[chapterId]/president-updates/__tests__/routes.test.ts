import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { mockPrisma, mockAuth } = vi.hoisted(() => {
  const mockAuth = vi.fn();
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
  return { mockPrisma, mockAuth };
});

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));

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
  mockPrisma.user.findUnique
    .mockResolvedValueOnce({
      memberId: "m1",
      member: { designations: [{ roleDefinition: { slug: "showrunner" } }] },
    })
    .mockResolvedValueOnce({
      memberId: "m1",
      member: { designations: [{ roleDefinition: { slug: "showrunner" } }] },
    });
}

/** User with the president designation (can approve, cannot manage). */
function mockPresidentSession() {
  mockAuth.mockResolvedValue({
    user: { id: "u-president", role: "LT_MEMBER", chapterId: CHAPTER_ID },
  });
  mockPrisma.user.findUnique
    .mockResolvedValueOnce({
      memberId: "m2",
      member: { designations: [{ roleDefinition: { slug: "president" } }] },
    })
    .mockResolvedValueOnce({
      memberId: "m2",
      member: { designations: [{ roleDefinition: { slug: "president" } }] },
    })
    .mockResolvedValueOnce({ memberId: "m2" });
}

function mockPlainMemberSession() {
  mockAuth.mockResolvedValue({
    user: { id: "u3", role: "LT_MEMBER", chapterId: CHAPTER_ID },
  });
  mockPrisma.user.findUnique
    .mockResolvedValueOnce({ memberId: "m3", member: { designations: [] } })
    .mockResolvedValueOnce({ memberId: "m3", member: { designations: [] } });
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
          submittedBy: "u-showrunner",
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