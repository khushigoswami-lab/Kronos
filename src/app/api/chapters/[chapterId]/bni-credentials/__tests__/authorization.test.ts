import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { mockAuth, mockAuthorize, mockLegacyAccess, mockEncrypt, mockPrisma } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorize: vi.fn(),
  mockLegacyAccess: vi.fn(),
  mockEncrypt: vi.fn(),
  mockPrisma: {
    chapter: { findUnique: vi.fn() },
    bniCredential: { findUnique: vi.fn(), update: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn() },
    bniFetchJob: { updateMany: vi.fn(), create: vi.fn() },
    bniFetchSchedule: { updateMany: vi.fn(), upsert: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/chapter-api-access", () => ({ userMayAccessChapterRoute: mockLegacyAccess }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorize,
}));
vi.mock("@/lib/crypto/credentials", () => ({ encryptCredentials: mockEncrypt }));

import { DELETE, GET, POST } from "../route";

const CHAPTER_ID = "11111111-1111-4111-8111-111111111111";
const params = { params: Promise.resolve({ chapterId: CHAPTER_ID }) };

function request(method = "GET", body?: unknown) {
  return new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/bni-credentials`, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("BNI credential central authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ user: { id: "admin-a", role: "CHAPTER_ADMIN" } });
    mockAuthorize.mockResolvedValue({
      ok: true,
      actor: {
        userId: "admin-a",
        role: "CHAPTER_ADMIN",
        chapterId: CHAPTER_ID,
        memberId: null,
        capabilities: ["chapter.manage"],
        permissionRevision: "test",
      },
    });
    mockLegacyAccess.mockResolvedValue(true);
    mockPrisma.bniCredential.findUnique.mockResolvedValue({
      id: "credential-a",
      bniConnectChapterName: "Coverage Alpha",
      isValidated: false,
      validationStatus: "FAILED",
      validationError: "provider diagnostic must stay private",
      lastValidatedAt: new Date("2026-10-03T00:00:00.000Z"),
      createdAt: new Date("2026-10-01T00:00:00.000Z"),
      updatedAt: new Date("2026-10-03T00:00:00.000Z"),
    });
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_ID });
    mockEncrypt.mockReturnValue({
      encryptedUsername: "encrypted-user",
      encryptedPassword: "encrypted-password",
      iv: "iv",
    });
  });

  it.each([
    ["GET", () => GET(request(), params), () => expect(mockPrisma.bniCredential.findUnique).not.toHaveBeenCalled()],
    ["POST", () => POST(request("POST", { username: "user", password: "password" }), params), () => expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled()],
    ["DELETE", () => DELETE(request("DELETE"), params), () => expect(mockPrisma.bniCredential.deleteMany).not.toHaveBeenCalled()],
  ] as const)("denies a foreign LT %s before credential side effects", async (_verb, call, expectNoSideEffect) => {
    mockAuth.mockResolvedValue({ user: { id: "foreign-lt", role: "LT_MEMBER" } });
    mockAuthorize.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await call();

    expect(response.status).toBe(403);
    expectNoSideEffect();
  });

  it("denies an inactive chapter-admin old cookie before a credential read", async () => {
    mockAuth.mockResolvedValue({ user: { id: "inactive-admin", role: "CHAPTER_ADMIN" } });
    mockAuthorize.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await GET(request(), params);

    expect(response.status).toBe(403);
    expect(mockPrisma.bniCredential.findUnique).not.toHaveBeenCalled();
  });

  it("requires explicit chapter context for a super admin before a credential read", async () => {
    mockAuth.mockResolvedValue({ user: { id: "sa", role: "SUPER_ADMIN" } });
    mockAuthorize.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "An explicit chapter context is required" }, { status: 400 }),
    });

    const response = await GET(request(), { params: Promise.resolve({ chapterId: "" }) });

    expect(response.status).toBe(400);
    expect(mockPrisma.bniCredential.findUnique).not.toHaveBeenCalled();
  });

  it("allows an own chapter admin GET without returning credential or provider diagnostic bytes", async () => {
    const response = await GET(request(), params);
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(mockAuthorize).toHaveBeenCalledWith(expect.anything(), CHAPTER_ID, "chapter.manage");
    expect(JSON.stringify(payload)).not.toContain("provider diagnostic must stay private");
    expect(payload).toMatchObject({
      hasCredentials: true,
      hasValidationError: true,
      bniConnectChapterName: "Coverage Alpha",
    });
    expect(payload).not.toHaveProperty("validationError");
    expect(payload).not.toHaveProperty("encryptedUsername");
    expect(payload).not.toHaveProperty("encryptedPassword");
    expect(payload).not.toHaveProperty("iv");
  });

  it("saves own chapter credentials as pending validation without scheduling or creating a job", async () => {
    mockPrisma.bniCredential.findUnique.mockResolvedValue(null);
    mockPrisma.bniCredential.upsert.mockResolvedValue({});
    mockPrisma.bniFetchJob.updateMany.mockResolvedValue({ count: 0 });

    const response = await POST(
      request("POST", { username: "user", password: "password" }),
      params,
    );
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(mockAuthorize).toHaveBeenCalledWith(expect.anything(), CHAPTER_ID, "chapter.manage");
    expect(mockPrisma.bniCredential.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          validationStatus: "PENDING_VALIDATION",
          createdBy: "admin-a",
        }),
        update: expect.objectContaining({ validationStatus: "PENDING_VALIDATION" }),
      }),
    );
    expect(mockPrisma.bniFetchSchedule.upsert).not.toHaveBeenCalled();
    expect(mockPrisma.bniFetchJob.create).not.toHaveBeenCalled();
    expect(payload).not.toHaveProperty("jobId");
  });

  it("does not delete credentials or disable a foreign chapter schedule after central denial", async () => {
    mockAuth.mockResolvedValue({ user: { id: "foreign-lt", role: "LT_MEMBER" } });
    mockAuthorize.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await DELETE(request("DELETE"), params);

    expect(response.status).toBe(403);
    expect(mockPrisma.bniCredential.deleteMany).not.toHaveBeenCalled();
    expect(mockPrisma.bniFetchSchedule.updateMany).not.toHaveBeenCalled();
  });
});
