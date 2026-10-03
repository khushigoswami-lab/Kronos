import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { mockPrisma, mockAuth, mockSeedMissing } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockPrisma: {
    user: { findUnique: vi.fn() },
    chapter: { findUnique: vi.fn() },
  },
  mockSeedMissing: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/seedRoleDefaults", () => ({
  seedMissingDefaultRoles: mockSeedMissing,
}));

import { POST } from "../route";

const CHAPTER_ID = "chapter-1";

function makeRequest() {
  return new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/role-definitions/seed-missing`, {
    method: "POST",
  });
}

function makeParams(chapterId = CHAPTER_ID) {
  return { params: Promise.resolve({ chapterId }) };
}

describe("POST /api/chapters/[chapterId]/role-definitions/seed-missing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ user: { id: "actor" } });
    mockPrisma.user.findUnique.mockResolvedValue({
      id: "actor", role: "SUPER_ADMIN", status: "ACTIVE", activationPending: false,
      chapterId: null, memberId: null, allowedPages: [], updatedAt: new Date("2026-10-03"),
    });
    mockPrisma.chapter.findUnique.mockResolvedValue({
      id: CHAPTER_ID, status: "ACTIVE", settings: {}, updatedAt: new Date("2026-10-03"),
    });
  });

  it("returns 401 without a session", async () => {
    mockAuth.mockResolvedValue(null);
    const response = await POST(makeRequest(), makeParams());
    expect(response.status).toBe(401);
    expect(mockSeedMissing).not.toHaveBeenCalled();
  });

  it("returns the retained 409 to a live chapter manager without invoking the retired seed helper", async () => {
    const response = await POST(makeRequest(), makeParams());
    expect(response.status).toBe(409);
    const json = await response.json();
    expect(json.error).toContain("retired");
    expect(mockSeedMissing).not.toHaveBeenCalled();
  });

  it("uses the typed roles.manage guard before returning the retained response", async () => {
    const response = await POST(makeRequest(), makeParams());
    expect(response.status).toBe(409);
    expect(mockPrisma.user.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "actor" } }));
    expect(mockPrisma.chapter.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: CHAPTER_ID } }));
    expect(mockSeedMissing).not.toHaveBeenCalled();
  });
});
