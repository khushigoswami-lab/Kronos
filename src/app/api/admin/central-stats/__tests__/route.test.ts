import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { GET, PATCH } from "../route";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    platformSettings: { findUnique: vi.fn(), upsert: vi.fn() },
  },
}));

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  CANONICAL_GLOBAL_STATS,
  CANONICAL_INDIA_STATS,
} from "@/lib/central-stats";

const CURRENT_ACTOR = {
  id: "super1",
  role: "SUPER_ADMIN",
  status: "ACTIVE",
  activationPending: false,
  chapterId: null,
  memberId: null,
  updatedAt: new Date("2026-10-03T00:00:00Z"),
};

function patchRequest(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/admin/central-stats", {
    method: "PATCH",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
}

describe("/api/admin/central-stats route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.user.findUnique).mockResolvedValue(CURRENT_ACTOR as any);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("GET", () => {
    it("returns 401 when not authenticated", async () => {
      vi.mocked(auth).mockResolvedValue(null as any);
      const res = await GET();
      expect(res.status).toBe(401);
    });

    it("returns 403 when not SUPER_ADMIN", async () => {
      vi.mocked(auth).mockResolvedValue({ user: { id: "user1", role: "CHAPTER_ADMIN" } } as any);
      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        ...CURRENT_ACTOR,
        id: "user1",
        role: "CHAPTER_ADMIN",
      } as any);

      const res = await GET();
      expect(res.status).toBe(403);
    });

    it("returns platform central stats for SUPER_ADMIN", async () => {
      vi.mocked(auth).mockResolvedValue({ user: { id: "super1", role: "SUPER_ADMIN" } } as any);
      vi.mocked(prisma.platformSettings.findUnique).mockResolvedValue({
        centralGlobalStats: [{ value: "11,800", label: "Chapters" }],
        centralIndiaStats: [{ value: "1,500", label: "Chapters" }],
      } as any);

      const res = await GET();
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.data.globalStats).toEqual([{ value: "11,800", label: "Chapters" }]);
      expect(data.data.indiaStats).toEqual([{ value: "1,500", label: "Chapters" }]);
    });
  });

  describe("PATCH", () => {
    it("returns 401 when not authenticated", async () => {
      vi.mocked(auth).mockResolvedValue(null as any);
      const res = await PATCH(patchRequest({}));
      expect(res.status).toBe(401);
    });

    it("returns 403 when not SUPER_ADMIN", async () => {
      vi.mocked(auth).mockResolvedValue({ user: { id: "user1", role: "CHAPTER_ADMIN" } } as any);
      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        ...CURRENT_ACTOR,
        id: "user1",
        role: "CHAPTER_ADMIN",
      } as any);

      const res = await PATCH(patchRequest({}));
      expect(res.status).toBe(403);
    });

    it("returns 400 when body fails schema validation", async () => {
      vi.mocked(auth).mockResolvedValue({ user: { id: "super1", role: "SUPER_ADMIN" } } as any);
      const res = await PATCH(patchRequest({ globalStats: [{ value: "" }] }));
      expect(res.status).toBe(400);
    });

    it("successfully updates PlatformSettings singleton for SUPER_ADMIN", async () => {
      vi.mocked(auth).mockResolvedValue({ user: { id: "super1", role: "SUPER_ADMIN" } } as any);
      const updatedGlobal = [{ value: "12,000", label: "Global Chapters", icon: "chapters" }];
      const updatedIndia = [{ value: "1,600", label: "India Chapters", icon: "chapters" }];

      vi.mocked(prisma.platformSettings.upsert).mockResolvedValue({} as any);
      vi.mocked(prisma.platformSettings.findUnique).mockResolvedValue({
        centralGlobalStats: updatedGlobal,
        centralIndiaStats: updatedIndia,
      } as any);

      const res = await PATCH(
        patchRequest({
          globalStats: updatedGlobal,
          indiaStats: updatedIndia,
        })
      );

      expect(res.status).toBe(200);
      expect(prisma.platformSettings.upsert).toHaveBeenCalledWith({
        where: { id: "singleton" },
        create: {
          id: "singleton",
          centralGlobalStats: updatedGlobal,
          centralIndiaStats: updatedIndia,
          updatedBy: "super1",
        },
        update: {
          centralGlobalStats: updatedGlobal,
          centralIndiaStats: updatedIndia,
          updatedBy: "super1",
        },
      });

      const body = await res.json();
      expect(body.data.globalStats).toEqual(updatedGlobal);
      expect(body.data.indiaStats).toEqual(updatedIndia);
    });
  });
});
