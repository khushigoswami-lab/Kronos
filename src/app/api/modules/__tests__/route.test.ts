import { describe, test, expect, vi, afterEach } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { GET, POST } from "../route";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizePlatformAction: vi.fn(async (session: { user?: { role?: string } } | null) => !session ? { ok: false, response: NextResponse.json({}, { status: 401 }) } : session.user?.role !== "SUPER_ADMIN" ? { ok: false, response: NextResponse.json({}, { status: 403 }) } : { ok: true, actor: { userId: "fixture-admin" } }) }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    module: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
    },
  },
}));
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function makeRequest(body?: unknown): NextRequest {
  return new NextRequest("http://localhost/api/modules", {
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
    headers: { "content-type": "application/json" },
  });
}

const FIXTURE_MODULE = {
  id: "mod-1",
  key: "traffic-lights",
  name: "Traffic Lights",
  description: null,
  pricePerMemberPerTenure: 20,
  currency: "INR",
  status: "ACTIVE",
  displayOrder: 1,
  subFeatures: [],
};

describe("GET /api/modules", () => {
  afterEach(() => vi.restoreAllMocks());

  test("returns 401 when not authenticated", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    const response = await GET();
    expect(response.status).toBe(401);
  });

  test("returns 403 when not super admin", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "CHAPTER_ADMIN" } } as never);
    const response = await GET();
    expect(response.status).toBe(403);
  });

  test("returns all modules for a super admin", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN" } } as never);
    vi.mocked(prisma.module.findMany).mockResolvedValue([FIXTURE_MODULE] as never);
    const response = await GET();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data).toEqual([{ ...FIXTURE_MODULE, pricePerMemberPerTenure: 20 }]);
  });
});

describe("POST /api/modules", () => {
  afterEach(() => vi.restoreAllMocks());

  test("returns 401 when not authenticated", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    const response = await POST(makeRequest({ key: "test-module-key", name: "Test", pricePerMemberPerTenure: 10 }));
    expect(response.status).toBe(401);
  });

  test("creates a module for a super admin", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN" } } as never);
    vi.mocked(prisma.module.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.module.create).mockResolvedValue({
      ...FIXTURE_MODULE,
      key: "test-module-key",
      name: "Test Module",
      pricePerMemberPerTenure: 10,
    } as never);
    const response = await POST(
      makeRequest({ key: "test-module-key", name: "Test Module", pricePerMemberPerTenure: 10 })
    );
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.data.key).toBe("test-module-key");
  });

  test("returns 400 when the key already exists", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN" } } as never);
    vi.mocked(prisma.module.findUnique).mockResolvedValue(FIXTURE_MODULE as never);
    const response = await POST(
      makeRequest({ key: "traffic-lights", name: "Dup", pricePerMemberPerTenure: 10 })
    );
    expect(response.status).toBe(400);
  });

  test("returns 400 on invalid payload", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN" } } as never);
    const response = await POST(makeRequest({ name: "No key" }));
    expect(response.status).toBe(400);
  });
});
