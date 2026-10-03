import { describe, test, expect, vi, afterEach, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { GET, PATCH } from "../route";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: { user: { findUnique: vi.fn() }, platformSettings: { upsert: vi.fn() } },
}));

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const CURRENT_ACTOR = { id: "u1", role: "SUPER_ADMIN", status: "ACTIVE", activationPending: false, chapterId: null, memberId: null, updatedAt: new Date("2026-10-03T00:00:00Z") };
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(prisma.user.findUnique).mockResolvedValue(CURRENT_ACTOR as never);
});

const FIXTURE = {
  id: "singleton",
  tenureMonths: 6,
  gracePeriodDays: 2,
  updatedAt: new Date("2026-01-01"),
  updatedBy: null,
};

function patchRequest(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/admin/billing-settings", {
    method: "PATCH",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
}

describe("GET /api/admin/billing-settings", () => {
  afterEach(() => vi.restoreAllMocks());

  test("returns 401 when not authenticated", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    const response = await GET();
    expect(response.status).toBe(401);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  test("returns 403 when not SUPER_ADMIN", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "CHAPTER_ADMIN", id: "ca1" } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ ...CURRENT_ACTOR, id: "ca1", role: "CHAPTER_ADMIN" } as never);
    const response = await GET();
    expect(response.status).toBe(403);
  });

  test("returns the settings row for a SUPER_ADMIN", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN", id: "u1" } } as never);
    (prisma.platformSettings.upsert as ReturnType<typeof vi.fn>).mockResolvedValue(FIXTURE);
    const response = await GET();
    expect(response.status).toBe(200);
    expect((await response.json()).data).toEqual({
      ...FIXTURE,
      updatedAt: FIXTURE.updatedAt.toISOString(),
    });
  });
});

describe("PATCH /api/admin/billing-settings", () => {
  afterEach(() => vi.restoreAllMocks());

  test("returns 403 when not SUPER_ADMIN", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "CHAPTER_ADMIN", id: "ca1" } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ ...CURRENT_ACTOR, id: "ca1", role: "CHAPTER_ADMIN" } as never);
    const response = await PATCH(patchRequest({ gracePeriodDays: 5 }));
    expect(response.status).toBe(403);
  });

  test("rejects an invalid body", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN", id: "u1" } } as never);
    const response = await PATCH(patchRequest({ gracePeriodDays: -1 }));
    expect(response.status).toBe(400);
  });

  test("updates and returns the settings row", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN", id: "u1" } } as never);
    (prisma.platformSettings.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...FIXTURE,
      gracePeriodDays: 5,
      updatedBy: "u1",
    });
    const response = await PATCH(patchRequest({ gracePeriodDays: 5 }));
    expect(response.status).toBe(200);
    expect((await response.json()).data.gracePeriodDays).toBe(5);
    expect(prisma.platformSettings.upsert).toHaveBeenCalledWith({
      where: { id: "singleton" },
      create: { id: "singleton", gracePeriodDays: 5, updatedBy: "u1" },
      update: { gracePeriodDays: 5, updatedBy: "u1" },
    });
  });
});
