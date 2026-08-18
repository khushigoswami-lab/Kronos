import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { mockPrisma, mockAuth } = vi.hoisted(() => {
  const mockAuth = vi.fn();
  const mockPrisma = {
    user: { findUnique: vi.fn() },
    meetingScript: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  };
  return { mockPrisma, mockAuth };
});

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));

import { GET, POST } from "../route";
import { PATCH, DELETE } from "../[scriptId]/route";

const CHAPTER_ID = "chapter-1";
const SCRIPT_ID = "script-1";

function makeParams(chapterId = CHAPTER_ID, scriptId = SCRIPT_ID) {
  return {
    params: Promise.resolve({ chapterId, scriptId }),
  };
}

function makeRequest(url: string, method = "GET", body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

/** Simulate the authorization lookup: manager = operator account. */
function mockManagerSession() {
  mockAuth.mockResolvedValue({
    user: { id: "u1", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID },
  });
  mockPrisma.user.findUnique.mockResolvedValue({ memberId: null, member: null });
}

function mockPlainMemberSession() {
  mockAuth.mockResolvedValue({
    user: { id: "u2", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID },
  });
  mockPrisma.user.findUnique.mockResolvedValue({
    memberId: "m1",
    member: { designations: [] },
  });
}

const scriptRow = {
  id: SCRIPT_ID,
  title: "Opening",
  content: "Good morning everyone",
  createdAt: new Date(),
  updatedAt: new Date(),
  createdBy: "u1",
  updatedBy: "u1",
};

describe("meeting-scripts routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockManagerSession();
  });

  it("GET returns scripts for managers", async () => {
    mockPrisma.meetingScript.findMany.mockResolvedValue([scriptRow]);
    const res = await GET(makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meeting-scripts`), makeParams());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data).toHaveLength(1);
    expect(mockPrisma.meetingScript.findMany).toHaveBeenCalledWith({
      where: { chapterId: CHAPTER_ID },
      orderBy: { updatedAt: "desc" },
      select: expect.any(Object),
    });
  });

  it("GET returns 403 for plain member logins", async () => {
    mockPlainMemberSession();
    const res = await GET(makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meeting-scripts`), makeParams());
    expect(res.status).toBe(403);
  });

  it("GET returns 401 without a session", async () => {
    mockAuth.mockResolvedValue(null);
    const res = await GET(makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meeting-scripts`), makeParams());
    expect(res.status).toBe(401);
  });

  it("POST creates a script with the session user as creator", async () => {
    mockPrisma.meetingScript.create.mockResolvedValue(scriptRow);
    const res = await POST(
      makeRequest(
        `http://x/api/chapters/${CHAPTER_ID}/meeting-scripts`,
        "POST",
        { title: "Opening", content: "Welcome everyone" },
      ),
      makeParams(),
    );
    expect(res.status).toBe(201);
    expect(mockPrisma.meetingScript.create).toHaveBeenCalledWith({
      data: {
        chapterId: CHAPTER_ID,
        title: "Opening",
        content: "Welcome everyone",
        createdBy: "u1",
        updatedBy: "u1",
      },
      select: expect.any(Object),
    });
  });

  it("POST rejects an empty title with 400", async () => {
    const res = await POST(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meeting-scripts`, "POST", {
        title: "",
        content: "x",
      }),
      makeParams(),
    );
    expect(res.status).toBe(400);
    expect(mockPrisma.meetingScript.create).not.toHaveBeenCalled();
  });

  it("PATCH edits a script and records updatedBy", async () => {
    mockPrisma.meetingScript.findFirst.mockResolvedValue({ id: SCRIPT_ID });
    mockPrisma.meetingScript.update.mockResolvedValue({ ...scriptRow, title: "New title" });
    const res = await PATCH(
      makeRequest(
        `http://x/api/chapters/${CHAPTER_ID}/meeting-scripts/${SCRIPT_ID}`,
        "PATCH",
        { title: "New title" },
      ),
      makeParams(),
    );
    expect(res.status).toBe(200);
    expect(mockPrisma.meetingScript.update).toHaveBeenCalledWith({
      where: { id: SCRIPT_ID },
      data: { title: "New title", updatedBy: "u1" },
      select: expect.any(Object),
    });
  });

  it("PATCH returns 404 when the script belongs to another chapter", async () => {
    mockPrisma.meetingScript.findFirst.mockResolvedValue(null);
    const res = await PATCH(
      makeRequest(
        `http://x/api/chapters/${CHAPTER_ID}/meeting-scripts/${SCRIPT_ID}`,
        "PATCH",
        { title: "X" },
      ),
      makeParams(),
    );
    expect(res.status).toBe(404);
  });

  it("DELETE removes the script", async () => {
    mockPrisma.meetingScript.findFirst.mockResolvedValue({ id: SCRIPT_ID });
    mockPrisma.meetingScript.delete.mockResolvedValue({});
    const res = await DELETE(
      makeRequest(
        `http://x/api/chapters/${CHAPTER_ID}/meeting-scripts/${SCRIPT_ID}`,
        "DELETE",
      ),
      makeParams(),
    );
    expect(res.status).toBe(200);
    expect(mockPrisma.meetingScript.delete).toHaveBeenCalledWith({ where: { id: SCRIPT_ID } });
  });
});
