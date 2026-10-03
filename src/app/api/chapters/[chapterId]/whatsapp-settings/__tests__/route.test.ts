// The live authorization contract is covered by live-authorization.pg.test.ts.
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: vi.fn(async () => ({ ok: true, actor: { userId: "u1", chapterId: "ch-1" } })),
}));
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { mockPrisma, mockAuth } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockPrisma: { chapter: { findUnique: vi.fn(), update: vi.fn() } },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET } from "../route";

describe("GET whatsapp-settings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({
      user: { id: "u1", role: "CHAPTER_ADMIN", chapterId: "ch-1" },
    });
    mockPrisma.chapter.findUnique.mockResolvedValue({
      whatsappPhoneNumberId: "123",
      whatsappTokenCiphertext: "ciphertext-secret",
    });
  });

  it("masks the token and never returns the ciphertext", async () => {
    const res = await GET(new NextRequest("http://x"), {
      params: Promise.resolve({ chapterId: "ch-1" }),
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.tokenMasked).toBe("••••••••");
    expect(JSON.stringify(json)).not.toContain("ciphertext-secret");
    expect(json.data).not.toHaveProperty("accessToken");
  });
});
