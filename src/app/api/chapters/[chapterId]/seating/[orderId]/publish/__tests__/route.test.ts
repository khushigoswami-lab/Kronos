/**
 * TDD tests for POST /api/chapters/:chapterId/seating/:orderId/publish
 *
 * Tests written BEFORE implementation (Red phase).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// --- Mocks ---

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    seatingOrder: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));

// Import after mocks are set up
import { POST } from "../route";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// Typed mock helpers
const mockAuth = vi.mocked(auth);
const mockFindUnique = vi.mocked(prisma.seatingOrder.findUnique);
const mockUpdate = vi.mocked(prisma.seatingOrder.update);

// Builds a minimal NextRequest for the route
function makeRequest(method = "POST"): NextRequest {
  return new NextRequest("http://localhost/api/chapters/ch1/seating/ord1/publish", {
    method,
  });
}

// Builds the route params object matching Next.js 16 (Promise<params>)
function makeParams(chapterId: string, orderId: string) {
  return { params: Promise.resolve({ chapterId, orderId }) };
}

// A session for a chapter admin that belongs to ch1
const session = {
  user: { id: "u1", role: "CHAPTER_ADMIN", chapterId: "ch1", planKeys: ["ppt"] },
};

beforeEach(() => {
  vi.clearAllMocks();
  mockAuth.mockResolvedValue(session as never);
});

describe("POST /api/chapters/:chapterId/seating/:orderId/publish", () => {
  it("returns 200 with status PUBLISHED and publishedAt set when order is DRAFT", async () => {
    const now = new Date("2026-04-25T10:00:00.000Z");

    mockFindUnique.mockResolvedValue({
      id: "ord1",
      chapterId: "ch1",
      status: "DRAFT",
      monthLabel: "April 2026",
      publishedAt: null,
      publishedBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as never);

    mockUpdate.mockResolvedValue({
      id: "ord1",
      chapterId: "ch1",
      status: "PUBLISHED",
      monthLabel: "April 2026",
      publishedAt: now,
      publishedBy: null,
      createdAt: new Date(),
      updatedAt: now,
    } as never);

    const response = await POST(makeRequest(), makeParams("ch1", "ord1"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.status).toBe("PUBLISHED");
    expect(body.publishedAt).toBeTruthy();
  });

  it("calls prisma.seatingOrder.update with status PUBLISHED and a publishedAt date", async () => {
    mockFindUnique.mockResolvedValue({
      id: "ord1",
      chapterId: "ch1",
      status: "DRAFT",
    } as never);

    mockUpdate.mockResolvedValue({
      id: "ord1",
      chapterId: "ch1",
      status: "PUBLISHED",
      publishedAt: new Date(),
    } as never);

    await POST(makeRequest(), makeParams("ch1", "ord1"));

    expect(mockUpdate).toHaveBeenCalledOnce();
    const updateCall = mockUpdate.mock.calls[0][0];
    expect(updateCall.where).toEqual({ id: "ord1" });
    expect(updateCall.data.status).toBe("PUBLISHED");
    expect(updateCall.data.publishedAt).toBeInstanceOf(Date);
  });

  it("returns 400 with correct error message when order is already PUBLISHED", async () => {
    mockFindUnique.mockResolvedValue({
      id: "ord1",
      chapterId: "ch1",
      status: "PUBLISHED",
    } as never);

    const response = await POST(makeRequest(), makeParams("ch1", "ord1"));
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error).toBe("Only DRAFT orders can be published");
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("returns 404 when the orderId does not exist", async () => {
    mockFindUnique.mockResolvedValue(null);

    const response = await POST(makeRequest(), makeParams("ch1", "ord-nonexistent"));
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body.error).toBe("Not found");
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("returns 404 when the order belongs to a different chapterId", async () => {
    mockFindUnique.mockResolvedValue({
      id: "ord1",
      chapterId: "ch-other",
      status: "DRAFT",
    } as never);

    const response = await POST(makeRequest(), makeParams("ch1", "ord1"));
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body.error).toBe("Not found");
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("returns 401 when no session is present", async () => {
    mockAuth.mockResolvedValue(null as never);

    const response = await POST(makeRequest(), makeParams("ch1", "ord1"));
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body.error).toBe("Unauthorized");
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it("returns 403 when session user belongs to a different chapter", async () => {
    mockAuth.mockResolvedValue({
      user: { id: "u2", role: "CHAPTER_ADMIN", chapterId: "ch-other", planKeys: ["ppt"] },
    } as never);

    const response = await POST(makeRequest(), makeParams("ch1", "ord1"));
    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.error).toBe("Forbidden");
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it("allows SUPER_ADMIN to publish an order in any chapter", async () => {
    mockAuth.mockResolvedValue({
      user: { id: "u-admin", role: "SUPER_ADMIN", chapterId: null },
    } as never);

    mockFindUnique.mockResolvedValue({
      id: "ord1",
      chapterId: "ch1",
      status: "DRAFT",
    } as never);

    mockUpdate.mockResolvedValue({
      id: "ord1",
      chapterId: "ch1",
      status: "PUBLISHED",
      publishedAt: new Date(),
    } as never);

    const response = await POST(makeRequest(), makeParams("ch1", "ord1"));
    expect(response.status).toBe(200);
  });
});
