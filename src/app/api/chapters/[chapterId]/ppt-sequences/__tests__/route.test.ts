import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { mockAuth, mockAuthorize, mockPrisma } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorize: vi.fn(),
  mockPrisma: {
    pptSequence: {
      findMany: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
    },
    slideDefinition: { findMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  authorizePptChapterAction: mockAuthorize,
  pptAuthErrorResponse: (authorization: { status: number; error: string }) =>
    NextResponse.json({ error: authorization.error }, { status: authorization.status }),
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET, POST } from "../route";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("ppt-sequences", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(async (fn: (tx: typeof mockPrisma) => unknown) => fn(mockPrisma));
    mockAuth.mockResolvedValue({ user: { id: "old-session", role: "SUPER_ADMIN" } });
    mockAuthorize.mockResolvedValue({
      ok: true,
      chapterId: CHAPTER_ID,
      actor: { userId: "live-editor", chapterId: CHAPTER_ID, capabilities: ["ppt.read", "ppt.edit"] },
    });
  });

  it("denies a revoked old session before listing chapter sequences", async () => {
    mockAuthorize.mockResolvedValueOnce({ ok: false, status: 403, error: "Forbidden" });
    const res = await GET(new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/ppt-sequences`), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    expect(res.status).toBe(403);
    expect(mockPrisma.pptSequence.findMany).not.toHaveBeenCalled();
  });

  it("creates a named sequence of slide definition ids", async () => {
    const slideId = "11111111-1111-4111-8111-111111111111";
    mockPrisma.slideDefinition.findMany.mockResolvedValue([{ id: slideId }]);
    mockPrisma.pptSequence.create.mockResolvedValue({
      id: "seq-1",
      name: "Wednesday opener",
      orderedSlideDefinitionIds: [slideId],
    });
    const res = await POST(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/ppt-sequences`, {
        method: "POST",
        body: JSON.stringify({
          name: "Wednesday opener",
          orderedSlideDefinitionIds: [slideId],
        }),
      }),
      { params: Promise.resolve({ chapterId: CHAPTER_ID }) },
    );
    expect(res.status).toBe(201);
    expect(mockAuthorize).toHaveBeenCalledWith(expect.anything(), CHAPTER_ID, "ppt.edit");
    expect(mockPrisma.slideDefinition.findMany).toHaveBeenCalledWith({
      where: { id: { in: [slideId] }, chapterId: CHAPTER_ID },
      select: { id: true },
    });
    expect(mockPrisma.pptSequence.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ createdBy: "live-editor", updatedBy: "live-editor" }),
    }));
  });

  it("persists an intentionally empty deck without looking up slide definitions", async () => {
    mockPrisma.pptSequence.create.mockResolvedValue({
      id: "seq-empty",
      name: "Opening-only deck",
      orderedSlideDefinitionIds: [],
    });

    const res = await POST(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/ppt-sequences`, {
        method: "POST",
        body: JSON.stringify({ name: "Opening-only deck", orderedSlideDefinitionIds: [] }),
      }),
      { params: Promise.resolve({ chapterId: CHAPTER_ID }) },
    );

    expect(res.status).toBe(201);
    expect(mockPrisma.slideDefinition.findMany).not.toHaveBeenCalled();
    expect(mockPrisma.pptSequence.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ orderedSlideDefinitionIds: [] }),
    }));
  });

  it("rejects a foreign nested slide before it creates a sequence", async () => {
    mockPrisma.slideDefinition.findMany.mockResolvedValue([]);
    const res = await POST(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/ppt-sequences`, {
        method: "POST",
        body: JSON.stringify({
          name: "Foreign slide sequence",
          orderedSlideDefinitionIds: ["11111111-1111-4111-8111-111111111111"],
        }),
      }),
      { params: Promise.resolve({ chapterId: CHAPTER_ID }) },
    );
    expect(res.status).toBe(404);
    expect(mockPrisma.pptSequence.create).not.toHaveBeenCalled();
  });

  it("lists the default deck first, then most recently updated", async () => {
    mockPrisma.pptSequence.findMany.mockResolvedValue([]);
    const res = await GET(new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/ppt-sequences`), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    expect(res.status).toBe(200);
    expect(mockPrisma.pptSequence.findMany).toHaveBeenCalledWith({
      where: { chapterId: CHAPTER_ID },
      orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
    });
  });

  it("clears other defaults and creates the new default in one transaction", async () => {
    mockPrisma.pptSequence.create.mockResolvedValue({ id: "seq-2", isDefault: true });
    const res = await POST(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/ppt-sequences`, {
        method: "POST",
        body: JSON.stringify({ name: "Weekly deck", isDefault: true }),
      }),
      { params: Promise.resolve({ chapterId: CHAPTER_ID }) },
    );
    expect(res.status).toBe(201);
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    expect(mockPrisma.pptSequence.updateMany).toHaveBeenCalledWith({
      where: { chapterId: CHAPTER_ID, isDefault: true },
      data: { isDefault: false },
    });
    expect(mockPrisma.pptSequence.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ isDefault: true }),
    }));
    expect(mockPrisma.pptSequence.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
      mockPrisma.pptSequence.create.mock.invocationCallOrder[0],
    );
  });

  it("does not touch other defaults when the new deck is not the default", async () => {
    mockPrisma.pptSequence.create.mockResolvedValue({ id: "seq-3", isDefault: false });
    const res = await POST(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/ppt-sequences`, {
        method: "POST",
        body: JSON.stringify({ name: "Plain deck" }),
      }),
      { params: Promise.resolve({ chapterId: CHAPTER_ID }) },
    );
    expect(res.status).toBe(201);
    expect(mockPrisma.pptSequence.updateMany).not.toHaveBeenCalled();
  });
});
