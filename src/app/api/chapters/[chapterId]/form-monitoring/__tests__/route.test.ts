import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { mockPrisma, mockAuth, mockMayAccess } = vi.hoisted(() => {
  const mockAuth = vi.fn();
  const mockMayAccess = vi.fn();
  const mockPrisma = {
    chapter: { findUnique: vi.fn() },
    member: { findMany: vi.fn() },
  };
  return { mockPrisma, mockAuth, mockMayAccess };
});

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/chapter-api-access", () => ({ userMayAccessChapterRoute: mockMayAccess }));

import { GET } from "../route";

const CHAPTER_ID = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";

function makeRequest(): NextRequest {
  return new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/form-monitoring`);
}

function makeParams() {
  return { params: Promise.resolve({ chapterId: CHAPTER_ID }) };
}

describe("GET /api/chapters/[chapterId]/form-monitoring", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({
      user: { id: "u1", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID },
    });
    mockMayAccess.mockResolvedValue(true);
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_ID });
    mockPrisma.member.findMany.mockResolvedValue([
      {
        id: "m1",
        firstName: "Jane",
        lastName: "Doe",
        company: "Acme",
        profile: {
          displayFirstName: "Jane",
          displayLastName: "Doe",
          companyName: "Acme Inc",
          presentingCategory: "IT",
          submissions: [{ status: "APPROVED" }],
        },
      },
    ]);
  });

  it("returns 401 without a session", async () => {
    mockAuth.mockResolvedValue(null);
    const res = await GET(makeRequest(), makeParams());
    expect(res.status).toBe(401);
  });

  it("returns 403 for another chapter", async () => {
    mockAuth.mockResolvedValue({
      user: { id: "u1", role: "CHAPTER_ADMIN", chapterId: "other" },
    });
    mockMayAccess.mockResolvedValue(false);
    const res = await GET(makeRequest(), makeParams());
    expect(res.status).toBe(403);
  });

  it("returns form monitoring metrics", async () => {
    const res = await GET(makeRequest(), makeParams());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.metrics.totalFormsSent).toBe(1);
    expect(body.metrics.totalFormsCompleted).toBe(1);
    expect(body.metrics.submissionCompletionPercent).toBe(100);
  });
});
