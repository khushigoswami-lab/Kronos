import { describe, test, expect, vi, afterEach, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { PUT, DELETE } from "../route";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    moduleSubFeature: { findUnique: vi.fn(), update: vi.fn(), delete: vi.fn() },
  },
}));
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const CURRENT_ACTOR = { id: "u1", role: "SUPER_ADMIN", status: "ACTIVE", activationPending: false, chapterId: null, memberId: null, updatedAt: new Date("2026-10-03T00:00:00Z") };
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(prisma.user.findUnique).mockResolvedValue(CURRENT_ACTOR as never);
});

function makeRequest(method: string, body?: unknown): NextRequest {
  return new NextRequest("http://localhost/api/modules/test-id/sub-features/test-sf-id", {
    method,
    body: body ? JSON.stringify(body) : undefined,
    headers: { "content-type": "application/json" },
  });
}

function makeParams(id: string, subFeatureId: string) {
  return { params: Promise.resolve({ id, subFeatureId }) };
}

const FIXTURE_SUB_FEATURE = {
  id: "sf-1",
  moduleId: "mod-1",
  name: "Old Name",
  displayOrder: 0,
  isActive: true,
};

describe("/api/modules/:id/sub-features/:subFeatureId", () => {
  afterEach(() => vi.resetAllMocks());

  test("PUT updates a sub-feature's name for a super admin", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN", id: "u1" } } as never);
    vi.mocked(prisma.moduleSubFeature.findUnique).mockResolvedValue(FIXTURE_SUB_FEATURE as never);
    vi.mocked(prisma.moduleSubFeature.update).mockResolvedValue({
      ...FIXTURE_SUB_FEATURE,
      name: "New Name",
    } as never);
    const response = await PUT(
      makeRequest("PUT", { name: "New Name" }),
      makeParams("mod-1", "sf-1")
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.name).toBe("New Name");
  });

  test("DELETE removes a sub-feature for a super admin", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN", id: "u1" } } as never);
    vi.mocked(prisma.moduleSubFeature.findUnique).mockResolvedValue(FIXTURE_SUB_FEATURE as never);
    vi.mocked(prisma.moduleSubFeature.delete).mockResolvedValue(FIXTURE_SUB_FEATURE as never);
    const response = await DELETE(makeRequest("DELETE"), makeParams("mod-1", "sf-1"));
    expect(response.status).toBe(200);
  });

  test("PUT returns 401 when not authenticated", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    const response = await PUT(makeRequest("PUT", { name: "X" }), makeParams("mod-id", "sf-id"));
    expect(response.status).toBe(401);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  test("PUT returns 404 for a missing sub-feature", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN", id: "u1" } } as never);
    vi.mocked(prisma.moduleSubFeature.findUnique).mockResolvedValue(null);
    const response = await PUT(makeRequest("PUT", { name: "X" }), makeParams("mod-1", "missing-sf"));
    expect(response.status).toBe(404);
  });

  test("PUT returns 404 when subFeatureId belongs to a different module", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN", id: "u1" } } as never);
    vi.mocked(prisma.moduleSubFeature.findUnique).mockResolvedValue(FIXTURE_SUB_FEATURE as never);
    const response = await PUT(
      makeRequest("PUT", { name: "X" }),
      makeParams("wrong-module-id", "sf-1")
    );
    expect(response.status).toBe(404);
    const body = await response.json();
    expect(body.error).toBe("Sub-feature not found");
    expect(prisma.moduleSubFeature.update).not.toHaveBeenCalled();
  });

  test("DELETE returns 404 when subFeatureId belongs to a different module", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN", id: "u1" } } as never);
    vi.mocked(prisma.moduleSubFeature.findUnique).mockResolvedValue(FIXTURE_SUB_FEATURE as never);
    const response = await DELETE(makeRequest("DELETE"), makeParams("wrong-module-id", "sf-1"));
    expect(response.status).toBe(404);
    const body = await response.json();
    expect(body.error).toBe("Sub-feature not found");
    expect(prisma.moduleSubFeature.delete).not.toHaveBeenCalled();
  });
});
