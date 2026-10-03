import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { mockPrisma, mockAuth, mockAuthorize } = vi.hoisted(() => {
  const mockAuth = vi.fn();
  const mockAuthorize = vi.fn();
  const mockPrisma = {
    presidentTodo: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  };
  return { mockPrisma, mockAuth, mockAuthorize };
});

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorize,
}));

import { GET, POST } from "../route";
import { PATCH, DELETE } from "../[todoId]/route";

const CHAPTER_ID = "chapter-1";
const TODO_ID = "todo-1";

function makeParams(chapterId = CHAPTER_ID, todoId = TODO_ID) {
  return {
    params: Promise.resolve({ chapterId, todoId }),
  };
}

function makeRequest(url: string, method = "GET", body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

function mockManagerSession() {
  mockAuth.mockResolvedValue({
    user: { id: "u1", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID },
  });
  mockAuthorize.mockResolvedValue({
    ok: true,
    actor: {
      userId: "u1",
      role: "CHAPTER_ADMIN",
      chapterId: CHAPTER_ID,
      memberId: null,
      capabilities: ["president.todo.read", "president.todo.manage"],
      permissionRevision: "test",
    },
  });
}

function mockPlainMemberSession() {
  mockAuth.mockResolvedValue({
    user: { id: "u2", role: "LT_MEMBER", chapterId: CHAPTER_ID },
  });
  mockAuthorize.mockImplementation(async (_session, _chapterId, capability) => {
    if (capability === "president.todo.read") {
      return {
        ok: true,
        actor: {
          userId: "u2",
          role: "LT_MEMBER",
          chapterId: CHAPTER_ID,
          memberId: "m1",
          capabilities: ["president.todo.read"],
          permissionRevision: "test",
        },
      };
    }
    return {
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    };
  });
}

const todoRow = {
  id: TODO_ID,
  title: "Prepare agenda",
  notes: null,
  visibility: "ALL_MEMBERS",
  isCompleted: false,
  completedAt: null,
  completedBy: null,
  displayOrder: 1,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("president-todos routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockManagerSession();
  });

  it("GET shows ALL_MEMBERS + ROLE_HOLDERS to managers", async () => {
    mockPrisma.presidentTodo.findMany.mockResolvedValue([todoRow]);
    const res = await GET(makeRequest(`http://x/api/chapters/${CHAPTER_ID}/president-todos`), makeParams());
    expect(res.status).toBe(200);
    expect(mockPrisma.presidentTodo.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { chapterId: CHAPTER_ID } }),
    );
    const json = await res.json();
    expect(json.canManage).toBe(true);
  });

  it("GET filters to ALL_MEMBERS for plain member logins", async () => {
    mockPlainMemberSession();
    mockPrisma.presidentTodo.findMany.mockResolvedValue([]);
    const res = await GET(makeRequest(`http://x/api/chapters/${CHAPTER_ID}/president-todos`), makeParams());
    expect(res.status).toBe(200);
    expect(mockPrisma.presidentTodo.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { chapterId: CHAPTER_ID, visibility: "ALL_MEMBERS" },
      }),
    );
    const json = await res.json();
    expect(json.canManage).toBe(false);
  });

  it("GET returns 403 for users of other chapters", async () => {
    mockAuthorize.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });
    const res = await GET(makeRequest(`http://x/api/chapters/${CHAPTER_ID}/president-todos`), makeParams());
    expect(res.status).toBe(403);
    expect(mockPrisma.presidentTodo.findMany).not.toHaveBeenCalled();
  });

  it("GET returns the central 401 before a todo query without a session", async () => {
    mockAuth.mockResolvedValue(null);
    mockAuthorize.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    });

    const res = await GET(makeRequest(`http://x/api/chapters/${CHAPTER_ID}/president-todos`), makeParams());

    expect(res.status).toBe(401);
    expect(mockPrisma.presidentTodo.findMany).not.toHaveBeenCalled();
  });

  it("POST creates a to-do at the end of the list", async () => {
    mockPrisma.presidentTodo.findFirst.mockResolvedValue({ displayOrder: 4 });
    mockPrisma.presidentTodo.create.mockResolvedValue(todoRow);
    const res = await POST(
      makeRequest(
        `http://x/api/chapters/${CHAPTER_ID}/president-todos`,
        "POST",
        { title: "Prepare agenda", visibility: "ROLE_HOLDERS" },
      ),
      makeParams(),
    );
    expect(res.status).toBe(201);
    expect(mockPrisma.presidentTodo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          chapterId: CHAPTER_ID,
          title: "Prepare agenda",
          notes: null,
          visibility: "ROLE_HOLDERS",
          displayOrder: 5,
        },
      }),
    );
  });

  it("POST returns 403 for plain member logins", async () => {
    mockPlainMemberSession();
    const res = await POST(
      makeRequest(
        `http://x/api/chapters/${CHAPTER_ID}/president-todos`,
        "POST",
        { title: "X" },
      ),
      makeParams(),
    );
    expect(res.status).toBe(403);
    expect(mockPrisma.presidentTodo.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.presidentTodo.create).not.toHaveBeenCalled();
  });

  it("PATCH toggling completion stamps completedAt + completedBy", async () => {
    mockPrisma.presidentTodo.findFirst.mockResolvedValue({ id: TODO_ID, isCompleted: false });
    mockPrisma.presidentTodo.update.mockResolvedValue(todoRow);
    const res = await PATCH(
      makeRequest(
        `http://x/api/chapters/${CHAPTER_ID}/president-todos/${TODO_ID}`,
        "PATCH",
        { isCompleted: true },
      ),
      makeParams(),
    );
    expect(res.status).toBe(200);
    const call = mockPrisma.presidentTodo.update.mock.calls[0][0];
    expect(call.data.isCompleted).toBe(true);
    expect(call.data.completedAt).toBeInstanceOf(Date);
    expect(call.data.completedBy).toBe("u1");
  });

  it("PATCH un-completing clears completedAt + completedBy", async () => {
    mockPrisma.presidentTodo.findFirst.mockResolvedValue({ id: TODO_ID, isCompleted: true });
    mockPrisma.presidentTodo.update.mockResolvedValue(todoRow);
    const res = await PATCH(
      makeRequest(
        `http://x/api/chapters/${CHAPTER_ID}/president-todos/${TODO_ID}`,
        "PATCH",
        { isCompleted: false },
      ),
      makeParams(),
    );
    expect(res.status).toBe(200);
    const call = mockPrisma.presidentTodo.update.mock.calls[0][0];
    expect(call.data.isCompleted).toBe(false);
    expect(call.data.completedAt).toBeNull();
    expect(call.data.completedBy).toBeNull();
  });

  it("PATCH returns 403 for plain member logins", async () => {
    mockPlainMemberSession();
    const res = await PATCH(
      makeRequest(
        `http://x/api/chapters/${CHAPTER_ID}/president-todos/${TODO_ID}`,
        "PATCH",
        { isCompleted: true },
      ),
      makeParams(),
    );
    expect(res.status).toBe(403);
    expect(mockPrisma.presidentTodo.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.presidentTodo.update).not.toHaveBeenCalled();
  });

  it("DELETE removes the to-do", async () => {
    mockPrisma.presidentTodo.findFirst.mockResolvedValue({ id: TODO_ID });
    mockPrisma.presidentTodo.delete.mockResolvedValue({});
    const res = await DELETE(
      makeRequest(
        `http://x/api/chapters/${CHAPTER_ID}/president-todos/${TODO_ID}`,
        "DELETE",
      ),
      makeParams(),
    );
    expect(res.status).toBe(200);
    expect(mockPrisma.presidentTodo.delete).toHaveBeenCalledWith({ where: { id: TODO_ID } });
  });

  it("DELETE returns central denial before a nested todo lookup", async () => {
    mockPlainMemberSession();

    const res = await DELETE(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/president-todos/${TODO_ID}`, "DELETE"),
      makeParams(),
    );

    expect(res.status).toBe(403);
    expect(mockPrisma.presidentTodo.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.presidentTodo.delete).not.toHaveBeenCalled();
  });

  it("PATCH returns 404 before updating a foreign todo id", async () => {
    mockPrisma.presidentTodo.findFirst.mockResolvedValue(null);

    const res = await PATCH(
      makeRequest(
        `http://x/api/chapters/${CHAPTER_ID}/president-todos/${TODO_ID}`,
        "PATCH",
        { title: "Foreign" },
      ),
      makeParams(),
    );

    expect(res.status).toBe(404);
    expect(mockPrisma.presidentTodo.update).not.toHaveBeenCalled();
  });

  it("DELETE returns 404 before deleting a foreign todo id", async () => {
    mockPrisma.presidentTodo.findFirst.mockResolvedValue(null);

    const res = await DELETE(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/president-todos/${TODO_ID}`, "DELETE"),
      makeParams(),
    );

    expect(res.status).toBe(404);
    expect(mockPrisma.presidentTodo.delete).not.toHaveBeenCalled();
  });

  it("uses the read action for a plain member's visibility-filtered list", async () => {
    mockPlainMemberSession();
    mockPrisma.presidentTodo.findMany.mockResolvedValue([]);

    const res = await GET(makeRequest(`http://x/api/chapters/${CHAPTER_ID}/president-todos`), makeParams());

    expect(res.status).toBe(200);
    expect(mockAuthorize).toHaveBeenCalledWith(
      expect.anything(),
      CHAPTER_ID,
      "president.todo.read",
    );
  });
});
