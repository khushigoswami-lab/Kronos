import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/chapter-api-access", () => ({
  assertChapterRouteAccess: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapterModuleSubscription: { findMany: vi.fn() },
  },
}));
vi.mock("@/lib/seed-active-modules", () => ({
  revokeUnpaidAddonModuleSubscriptions: vi.fn(),
}));

import { auth } from "@/lib/auth";
import { assertChapterRouteAccess } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { revokeUnpaidAddonModuleSubscriptions } from "@/lib/seed-active-modules";
import { GET } from "./route";

describe("GET /api/chapters/:chapterId/plan-keys", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns active plan keys after revoking unpaid addons", async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { id: "u1", role: "SUPER_ADMIN" },
    } as never);
    vi.mocked(assertChapterRouteAccess).mockResolvedValue({
      chapter: {
        id: "ch-1",
        slug: "poseidon-test",
        name: "Poseidon-Test",
        status: "ACTIVE",
      },
    } as never);
    vi.mocked(revokeUnpaidAddonModuleSubscriptions).mockResolvedValue(1);
    vi.mocked(prisma.chapterModuleSubscription.findMany).mockResolvedValue([
      { module: { key: "traffic-lights" } },
    ] as never);

    const res = await GET(new NextRequest("http://localhost/api/chapters/ch-1/plan-keys"), {
      params: Promise.resolve({ chapterId: "ch-1" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(revokeUnpaidAddonModuleSubscriptions).toHaveBeenCalledWith(prisma, "ch-1");
    expect(body.data.planKeys).toEqual(["traffic-lights"]);
  });

  it("rejects unauthenticated callers", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    const res = await GET(new NextRequest("http://localhost/api/chapters/ch-1/plan-keys"), {
      params: Promise.resolve({ chapterId: "ch-1" }),
    });
    expect(res.status).toBe(401);
  });
});
