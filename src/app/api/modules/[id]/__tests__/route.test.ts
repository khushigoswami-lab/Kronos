import { describe, test, expect, vi, afterEach } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { GET, PUT, DELETE } from "../route";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizePlatformAction: vi.fn(async (session: { user?: { role?: string } } | null) => !session ? { ok: false, response: NextResponse.json({}, { status: 401 }) } : session.user?.role !== "SUPER_ADMIN" ? { ok: false, response: NextResponse.json({}, { status: 403 }) } : { ok: true, actor: { userId: "fixture-admin" } }) }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    module: { findUnique: vi.fn(), update: vi.fn(), delete: vi.fn() },
    chapterModuleSubscription: { count: vi.fn() },
    chapterServicePurchase: { count: vi.fn().mockResolvedValue(0) },
  },
}));
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function makeRequest(method: string, body?: unknown): NextRequest {
  return new NextRequest("http://localhost/api/modules/test-id", {
    method,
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
  description: null,
  pricePerMemberPerTenure: 10,
  currency: "INR",
  status: "ACTIVE",
  displayOrder: 1,
};

describe("/api/modules/:id", () => {
  afterEach(() => vi.restoreAllMocks());

  test("PUT returns 401 when not authenticated", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    const response = await PUT(makeRequest("PUT", { name: "New" }), makeParams("mod-1"));
    expect(response.status).toBe(401);
  });

  test("PUT updates a module's price for a super admin", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN" } } as never);
    vi.mocked(prisma.module.findUnique).mockResolvedValue(FIXTURE_MODULE as never);
    vi.mocked(prisma.module.update).mockResolvedValue({
      ...FIXTURE_MODULE,
      pricePerMemberPerTenure: 25,
    } as never);
    const response = await PUT(
      makeRequest("PUT", { pricePerMemberPerTenure: 25 }),
      makeParams("mod-1")
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.pricePerMemberPerTenure).toBe(25);
  });

  test("GET returns 404 for a missing module", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN" } } as never);
    vi.mocked(prisma.module.findUnique).mockResolvedValue(null);
    const response = await GET(makeRequest("GET"), makeParams("00000000-0000-0000-0000-000000000000"));
    expect(response.status).toBe(404);
  });

  test("DELETE blocks deletion when the module has a subscription", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN" } } as never);
    vi.mocked(prisma.module.findUnique).mockResolvedValue(FIXTURE_MODULE as never);
    vi.mocked(prisma.chapterModuleSubscription.count).mockResolvedValue(1);
    const response = await DELETE(makeRequest("DELETE"), makeParams("mod-1"));
    expect(response.status).toBe(409);
  });

  test("DELETE succeeds when the module has no subscriptions", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN" } } as never);
    vi.mocked(prisma.module.findUnique).mockResolvedValue(FIXTURE_MODULE as never);
    vi.mocked(prisma.chapterModuleSubscription.count).mockResolvedValue(0);
    vi.mocked(prisma.module.delete).mockResolvedValue(FIXTURE_MODULE as never);
    const response = await DELETE(makeRequest("DELETE"), makeParams("mod-1"));
    expect(response.status).toBe(200);
  });
});
