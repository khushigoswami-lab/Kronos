// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";

const { prisma } = vi.hoisted(() => ({ prisma: {
  user: { findUnique: vi.fn() },
  chapter: { findUnique: vi.fn() },
  bniCredential: { findUnique: vi.fn(), upsert: vi.fn(), update: vi.fn(), deleteMany: vi.fn() },
  bniFetchJob: { updateMany: vi.fn(), create: vi.fn() },
  bniFetchSchedule: { upsert: vi.fn(), updateMany: vi.fn() },
} }));

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));
vi.mock("@/lib/chapter-api-access", () => ({
  userMayAccessChapterRoute: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma }));
vi.mock("@/lib/crypto/credentials", () => ({
  encryptCredentials: vi.fn(() => ({
    encryptedUsername: "encrypted-user",
    encryptedPassword: "encrypted-password",
    iv: "iv",
  })),
}));

import { auth } from "@/lib/auth";
import { POST } from "../route";

describe("POST /api/chapters/:chapterId/bni-credentials", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: "admin-1", role: "SUPER_ADMIN" } } as never);
    prisma.user.findUnique.mockResolvedValue({
      id: "admin-1", role: "SUPER_ADMIN", status: "ACTIVE", chapterId: null,
      memberId: null, allowedPages: [], updatedAt: new Date("2026-10-03T00:00:00.000Z"),
    });
    prisma.chapter.findUnique.mockResolvedValue({
      id: "chapter-1", status: "ACTIVE", settings: {},
      updatedAt: new Date("2026-10-03T00:00:00.000Z"),
    });
    prisma.bniCredential.findUnique.mockResolvedValue({ id: "credential-1" });
    prisma.bniCredential.upsert.mockResolvedValue({ id: "credential-1" });
    prisma.bniFetchJob.updateMany.mockResolvedValue({ count: 0 });
  });

  test("keeps an explicitly disabled schedule disabled when credentials are re-saved", async () => {
    const response = await POST(
      new NextRequest("http://localhost/api/chapters/chapter-1/bni-credentials", {
        method: "POST",
        body: JSON.stringify({ username: "operator", password: "secret" }),
      }),
      { params: Promise.resolve({ chapterId: "chapter-1" }) }
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      message: "Credentials saved. Validate them explicitly before enabling automation.",
    });
    expect(prisma.bniFetchSchedule.upsert).not.toHaveBeenCalled();
    expect(prisma.bniFetchJob.create).not.toHaveBeenCalled();
  });
});
