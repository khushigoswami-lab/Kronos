import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { mockAuth, mockPrisma, mockMayAccess } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockMayAccess: vi.fn(),
  mockPrisma: {
    pptSequence: {
      findMany: vi.fn(),
      create: vi.fn(),
    },
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/chapter-api-access", () => ({ userMayAccessChapterRoute: mockMayAccess }));

import { GET, POST } from "../route";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("ppt-sequences", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMayAccess.mockResolvedValue(true);
  });

  it("returns 401 without a session", async () => {
    mockAuth.mockResolvedValue(null);
    const res = await GET(new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/ppt-sequences`), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    expect(res.status).toBe(401);
  });

  it("creates a named sequence of slide definition ids", async () => {
    mockAuth.mockResolvedValue({
      user: { id: "u1", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID, planKeys: ["ppt"] },
    });
    mockPrisma.pptSequence.create.mockResolvedValue({
      id: "seq-1",
      name: "Wednesday opener",
      orderedSlideDefinitionIds: ["11111111-1111-4111-8111-111111111111"],
    });
    const res = await POST(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/ppt-sequences`, {
        method: "POST",
        body: JSON.stringify({
          name: "Wednesday opener",
          orderedSlideDefinitionIds: ["11111111-1111-4111-8111-111111111111"],
        }),
      }),
      { params: Promise.resolve({ chapterId: CHAPTER_ID }) },
    );
    expect(res.status).toBe(201);
    expect(mockPrisma.pptSequence.create).toHaveBeenCalled();
  });
});
