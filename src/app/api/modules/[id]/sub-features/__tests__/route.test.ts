import { describe, test, expect, vi, afterEach, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "../route";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    module: { findUnique: vi.fn() },
    moduleSubFeature: { create: vi.fn() },
  },
}));
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const CURRENT_ACTOR = { id: "u1", role: "SUPER_ADMIN", status: "ACTIVE", activationPending: false, chapterId: null, memberId: null, updatedAt: new Date("2026-10-03T00:00:00Z") };
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(prisma.user.findUnique).mockResolvedValue(CURRENT_ACTOR as never);
});

function makeRequest(body?: unknown): NextRequest {
  return new NextRequest("http://localhost/api/modules/test-id/sub-features", {
    method: "POST",
    body: body ? JSON.stringify(body) : undefined,
    headers: { "content-type": "application/json" },
  });
}

function makeParams(id: string) {
  return { params: Promise.resolve({ id }) };
}

const FIXTURE_MODULE = {
  id: "mod-1",
  key: "traffic-lights",
  name: "Traffic Lights",
  pricePerMemberPerTenure: 10,
};

describe("POST /api/modules/:id/sub-features", () => {
  afterEach(() => vi.restoreAllMocks());

  test("returns 401 when not authenticated", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    const response = await POST(makeRequest({ name: "Evolution" }), makeParams("mod-1"));
    expect(response.status).toBe(401);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  test("returns 404 for a missing module", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN", id: "u1" } } as never);
    vi.mocked(prisma.module.findUnique).mockResolvedValue(null);
    const response = await POST(
      makeRequest({ name: "Evolution" }),
      makeParams("00000000-0000-0000-0000-000000000000")
    );
    expect(response.status).toBe(404);
  });

  test("creates a sub-feature for a super admin", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN", id: "u1" } } as never);
    vi.mocked(prisma.module.findUnique).mockResolvedValue(FIXTURE_MODULE as never);
    vi.mocked(prisma.moduleSubFeature.create).mockResolvedValue({
      id: "sf-1",
      moduleId: "mod-1",
      name: "Evolution",
      displayOrder: 0,
      isActive: true,
    } as never);
    const response = await POST(makeRequest({ name: "Evolution", displayOrder: 0 }), makeParams("mod-1"));
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.data.name).toBe("Evolution");
  });
});
