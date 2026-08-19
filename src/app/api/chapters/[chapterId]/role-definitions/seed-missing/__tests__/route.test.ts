import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { mockPrisma, mockAuth, mockSeedMissing } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockPrisma: {},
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
    mockSeedMissing.mockResolvedValue({ added: 3, slugs: ["education-coordinator"] });
  });

  it("returns 401 without a session", async () => {
    mockAuth.mockResolvedValue(null);
    const response = await POST(makeRequest(), makeParams());
    expect(response.status).toBe(401);
    expect(mockSeedMissing).not.toHaveBeenCalled();
  });

  it("seeds missing roles for a chapter admin with the ppt plan", async () => {
    mockAuth.mockResolvedValue({
      user: { role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID, planKeys: ["ppt"] },
    });
    const response = await POST(makeRequest(), makeParams());
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.data.added).toBe(3);
    expect(mockSeedMissing).toHaveBeenCalledWith(mockPrisma, CHAPTER_ID);
  });

  it("does not overwrite when the helper reports nothing missing", async () => {
    mockAuth.mockResolvedValue({
      user: { role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID, planKeys: ["ppt"] },
    });
    mockSeedMissing.mockResolvedValue({ added: 0, slugs: [] });
    const response = await POST(makeRequest(), makeParams());
    expect(response.status).toBe(200);
    expect((await response.json()).data.added).toBe(0);
  });
});
