import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));
vi.mock("@/lib/scoring/calculator", () => ({
  recalculateAllScores: vi.fn(() => Promise.resolve()),
}));

import { PUT } from "../route";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function putRequest(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/chapters/chapter-1", {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

function routeContext(chapterId = "chapter-1") {
  return { params: Promise.resolve({ chapterId }) };
}

describe("PUT /api/chapters/[chapterId]", () => {
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("allows SUPER_ADMIN to perform a full chapter update", async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: "SUPER_ADMIN", chapterId: null },
    } as never);
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
      id: "chapter-1",
      membershipFee: 1000,
    } as never);
    vi.mocked(prisma.chapter.update).mockResolvedValue({
      id: "chapter-1",
      name: "BNI Kronos",
      membershipFee: 1200,
      meetingDay: "THURSDAY",
    } as never);

    const response = await PUT(
      putRequest({
        name: "BNI Kronos",
        membershipFee: 1200,
        currency: "INR",
        timezone: "Asia/Kolkata",
        meetingDay: "THURSDAY",
        status: "ACTIVE",
      }),
      routeContext(),
    );

    expect(response.status).toBe(200);
    expect(prisma.chapter.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "chapter-1" },
        data: expect.objectContaining({
          name: "BNI Kronos",
          membershipFee: 1200,
          currency: "INR",
          timezone: "Asia/Kolkata",
          meetingDay: "THURSDAY",
          status: "ACTIVE",
        }),
      }),
    );
  });

  it("allows a CHAPTER_ADMIN to update only their chapter meeting day", async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: "CHAPTER_ADMIN", chapterId: "chapter-1" },
    } as never);
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
      id: "chapter-1",
      membershipFee: 1000,
    } as never);
    vi.mocked(prisma.chapter.update).mockResolvedValue({
      id: "chapter-1",
      meetingDay: "FRIDAY",
    } as never);

    const response = await PUT(putRequest({ meetingDay: "FRIDAY" }), routeContext());

    expect(response.status).toBe(200);
    expect(prisma.chapter.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "chapter-1" },
        data: { meetingDay: "FRIDAY" },
      }),
    );
  });

  it("allows a CHAPTER_ADMIN to update their chapter tagline", async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: "CHAPTER_ADMIN", chapterId: "chapter-1" },
    } as never);
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
      id: "chapter-1",
      membershipFee: 1000,
    } as never);
    vi.mocked(prisma.chapter.update).mockResolvedValue({
      id: "chapter-1",
      tagline: "Givers Gain",
    } as never);

    const response = await PUT(putRequest({ tagline: "Givers Gain" }), routeContext());

    expect(response.status).toBe(200);
    expect(prisma.chapter.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { tagline: "Givers Gain" },
      }),
    );
  });

  it("rejects a CHAPTER_ADMIN update with fields beyond meetingDay and tagline", async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: "CHAPTER_ADMIN", chapterId: "chapter-1" },
    } as never);

    const response = await PUT(
      putRequest({ meetingDay: "FRIDAY", name: "Renamed Chapter" }),
      routeContext(),
    );

    expect(response.status).toBe(403);
    expect(prisma.chapter.update).not.toHaveBeenCalled();
  });
});
