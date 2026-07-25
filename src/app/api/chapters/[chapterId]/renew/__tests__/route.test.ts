import { describe, test, expect, vi, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "../route";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    platformSettings: { upsert: vi.fn() },
    chapter: { update: vi.fn() },
    chapterModuleSubscription: { updateMany: vi.fn() },
  },
}));

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function makeRequest(): NextRequest {
  return new NextRequest("http://localhost/api/chapters/chapter-1/renew", { method: "POST" });
}

describe("POST /api/chapters/[chapterId]/renew", () => {
  afterEach(() => vi.restoreAllMocks());

  test("returns 401 when not authenticated", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    const response = await POST(makeRequest(), { params: Promise.resolve({ chapterId: "chapter-1" }) });
    expect(response.status).toBe(401);
  });

  test("returns 403 for a CHAPTER_ADMIN of a different chapter", async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: "CHAPTER_ADMIN", chapterId: "chapter-2" },
    } as never);
    const response = await POST(makeRequest(), { params: Promise.resolve({ chapterId: "chapter-1" }) });
    expect(response.status).toBe(403);
  });

  test("extends subscriptionRenewalDate and clears renewalPaymentFailedAt", async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: "CHAPTER_ADMIN", chapterId: "chapter-1" },
    } as never);
    (prisma.platformSettings.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({
      tenureMonths: 6,
    });
    (prisma.chapter.update as ReturnType<typeof vi.fn>).mockImplementation(({ data }: any) =>
      Promise.resolve({ id: "chapter-1", ...data })
    );

    const response = await POST(makeRequest(), { params: Promise.resolve({ chapterId: "chapter-1" }) });
    expect(response.status).toBe(200);

    const updateCall = (prisma.chapter.update as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(updateCall.where).toEqual({ id: "chapter-1" });
    expect(updateCall.data.renewalPaymentFailedAt).toBeNull();
    expect(updateCall.data.subscriptionRenewalDate).toBeInstanceOf(Date);
    expect(prisma.chapterModuleSubscription.updateMany).toHaveBeenCalledWith({
      where: { chapterId: "chapter-1", status: "ACTIVE" },
      data: { currentPeriodEnd: updateCall.data.subscriptionRenewalDate },
    });
  });

  test("SUPER_ADMIN can renew any chapter", async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: "SUPER_ADMIN", chapterId: null },
    } as never);
    (prisma.platformSettings.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({
      tenureMonths: 6,
    });
    (prisma.chapter.update as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "chapter-9" });

    const response = await POST(makeRequest(), { params: Promise.resolve({ chapterId: "chapter-9" }) });
    expect(response.status).toBe(200);
  });
});
