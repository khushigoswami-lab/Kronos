import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAuth, mockAuthorizePlatformAction, mockPrisma, mockTx, mockSeedDefaultRoles, mockSeedDefaultSlides, mockSeedActiveModules, mockReserveSlug, mockProvision } = vi.hoisted(() => {
  const tx = { chapter: { create: vi.fn() } }; const mockProvision = vi.fn();
  return {
    mockAuth: vi.fn(),
    mockAuthorizePlatformAction: vi.fn(),
    mockPrisma: { chapter: { findMany: vi.fn(), findUnique: vi.fn(), count: vi.fn() }, $transaction: vi.fn() },
    mockTx: tx,
    mockSeedDefaultRoles: vi.fn(),
    mockSeedDefaultSlides: vi.fn(),
    mockSeedActiveModules: vi.fn(),
    mockReserveSlug: vi.fn(),
    mockProvision,
  };
});

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizePlatformAction: mockAuthorizePlatformAction }));
vi.mock("@/lib/seedRoleDefaults", () => ({ seedDefaultRoles: mockSeedDefaultRoles, seedDefaultSlides: mockSeedDefaultSlides }));
vi.mock("@/lib/seed-active-modules", () => ({ seedActiveModuleSubscriptions: mockSeedActiveModules }));
vi.mock("@/lib/chapter-access", () => ({ reserveChapterSlugForCreate: mockReserveSlug }));
vi.mock("@/lib/roles/chapter-provisioning", () => ({ ChapterProvisioningError: class ChapterProvisioningError extends Error { constructor(message: string, public status: number) { super(message); } }, provisionChapterOnce: mockProvision }));

import { GET, POST } from "../route";

const liveSa = { user: { id: "sa-1", role: "SUPER_ADMIN" } };
const allowed = { ok: true, actor: { userId: "sa-1" } };

describe("/api/chapters platform authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue(liveSa);
    mockAuthorizePlatformAction.mockResolvedValue(allowed);
    mockPrisma.chapter.findMany.mockResolvedValue([]);
    mockPrisma.chapter.count.mockResolvedValue(0);
    mockPrisma.$transaction.mockImplementation(async (callback: (tx: typeof mockTx) => unknown) => callback(mockTx));
    mockReserveSlug.mockResolvedValue("approved-chapter");
    mockTx.chapter.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: "chapter-1", ...data, _count: { members: 0, users: 0 } }));
    mockSeedDefaultRoles.mockResolvedValue(undefined);
    mockSeedDefaultSlides.mockResolvedValue(undefined);
    mockSeedActiveModules.mockResolvedValue(undefined);
    mockProvision.mockResolvedValue({ state: "CREATED", result: { chapterId: "chapter-1" } });
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: "chapter-1", settings: { chapterLabel: "approved", requireProfileOtp: true }, _count: { members: 0, users: 0 } });
  });
  it("refuses a PIN in the provisioning settings so randomized encryption cannot alter receipt replay identity", async () => {
    vi.stubEnv("APP_SECRET", "synthetic-k4-only-0123456789abcdef0123456789");
    try {
      const response = await POST(new NextRequest("http://localhost/api/chapters", { method: "POST", body: JSON.stringify({ name: "Synthetic Chapter", memberBandId: "31-40", settings: { publicPin: "1234" } }) }));
      expect(response.status).toBe(400);
      expect(mockProvision).not.toHaveBeenCalled();
    } finally { vi.unstubAllEnvs(); }
  });

  it("returns the live guard denial without listing chapter metadata", async () => {
    mockAuthorizePlatformAction.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await GET(new NextRequest("http://localhost/api/chapters?search=private"));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Forbidden" });
    expect(mockAuthorizePlatformAction).toHaveBeenCalledWith(liveSa, "chapters.read");
    expect(mockPrisma.chapter.findMany).not.toHaveBeenCalled();
    expect(mockPrisma.chapter.count).not.toHaveBeenCalled();
  });

  it("creates trusted admin chapters with profile OTP required while preserving supplied settings", async () => {
    const response = await POST(new NextRequest("http://localhost/api/chapters", {
      method: "POST",
      body: JSON.stringify({
        name: "Approved Chapter",
        memberBandId: "31-40",
        meetingDay: "WEDNESDAY",
        settings: { chapterLabel: "approved" },
      }),
    }));

    expect(response.status).toBe(201);
    expect(mockAuthorizePlatformAction).toHaveBeenCalledWith(liveSa, "chapters.create");
    expect(await response.json()).toMatchObject({
      data: {
        settings: { chapterLabel: "approved", requireProfileOtp: true },
      },
    });
  });

  it.each([
    new Error("Synthetic internal database details"),
    Object.assign(new Error("Synthetic untrusted status"), { status: 503 }),
    { message: "Synthetic error-shaped object", status: 409 },
  ])("keeps unknown provisioning errors behind a safe 500 response (%#)", async error => {
    mockProvision.mockRejectedValueOnce(error);
    const response = await POST(new NextRequest("http://localhost/api/chapters", {
      method: "POST",
      body: JSON.stringify({ name: "Approved Chapter", memberBandId: "under-30" }),
    }));
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Internal server error" });
  });
});
