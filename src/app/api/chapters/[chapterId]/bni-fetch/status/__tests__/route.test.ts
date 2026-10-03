import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAuth, mockAuthorize, mockFailStale, mockPrisma } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorize: vi.fn(),
  mockFailStale: vi.fn(),
  mockPrisma: {
    bniFetchJob: {
      findFirst: vi.fn(),
      create: vi.fn(),
      deleteMany: vi.fn(),
      updateMany: vi.fn(),
    },
    bniFetchHistory: { findFirst: vi.fn() },
    importBatch: { findFirst: vi.fn() },
    rawActivityData: { findFirst: vi.fn() },
    bniFetchSchedule: { findUnique: vi.fn(), upsert: vi.fn(), update: vi.fn() },
    bniCredential: { findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorize,
}));
vi.mock("@/lib/bni-fetch-job-cleanup", () => ({
  activeFetchJobWhere: vi.fn((chapterId: string) => ({ chapterId })),
  failStaleChapterFetchJobs: mockFailStale,
}));

import { GET } from "../route";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const params = { params: Promise.resolve({ chapterId: CHAPTER_ID }) };

function request() {
  return new Request(`http://localhost/api/chapters/${CHAPTER_ID}/bni-fetch/status`) as never;
}

function allowedAuthorization() {
  return {
    ok: true,
    actor: { userId: "admin-a", chapterId: CHAPTER_ID, capabilities: ["credentials.read"] },
  };
}

function installReadDefaults() {
  mockAuth.mockResolvedValue({ user: { id: "admin-a", role: "CHAPTER_ADMIN" } });
  mockAuthorize.mockResolvedValue(allowedAuthorization());
  mockPrisma.bniFetchJob.findFirst.mockResolvedValue(null);
  mockPrisma.bniFetchHistory.findFirst.mockResolvedValue(null);
  mockPrisma.importBatch.findFirst.mockResolvedValue(null);
  mockPrisma.rawActivityData.findFirst.mockResolvedValue(null);
  mockPrisma.bniCredential.findUnique.mockResolvedValue({
    isValidated: true,
    lastValidatedAt: new Date("2026-10-03T00:00:00.000Z"),
    validationError: null,
  });
}

describe("GET /api/chapters/:chapterId/bni-fetch/status", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    installReadDefaults();
  });

  it("leaves an explicitly disabled schedule disabled across repeated polls", async () => {
    mockPrisma.bniFetchSchedule.findUnique.mockResolvedValue({
      isEnabled: false,
      nextScheduledAt: null,
      autoFetchPalms: true,
      autoFetchSponsor: true,
      autoFetchSlipsAudit: true,
    });

    const first = await GET(request(), params);
    const second = await GET(request(), params);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(await first.json()).toMatchObject({
      automation: { scheduleState: "DISABLED", credentialState: "VALIDATED" },
      schedule: { isEnabled: false },
    });
    expect(mockPrisma.bniFetchSchedule.upsert).not.toHaveBeenCalled();
    expect(mockPrisma.bniFetchSchedule.update).not.toHaveBeenCalled();
    expect(mockPrisma.bniFetchJob.create).not.toHaveBeenCalled();
    expect(mockPrisma.bniFetchJob.deleteMany).not.toHaveBeenCalled();
    expect(mockPrisma.bniFetchJob.updateMany).not.toHaveBeenCalled();
    expect(mockFailStale).not.toHaveBeenCalled();
  });

  it("reports a missing schedule as never configured without creating one", async () => {
    mockPrisma.bniFetchSchedule.findUnique.mockResolvedValue(null);

    const response = await GET(request(), params);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      automation: { scheduleState: "NEVER_CONFIGURED", credentialState: "VALIDATED" },
      schedule: null,
    });
    expect(mockPrisma.bniFetchSchedule.upsert).not.toHaveBeenCalled();
    expect(mockPrisma.bniFetchJob.create).not.toHaveBeenCalled();
  });

  it("reports missing credentials without repairing schedule or jobs", async () => {
    mockPrisma.bniFetchSchedule.findUnique.mockResolvedValue(null);
    mockPrisma.bniCredential.findUnique.mockResolvedValue(null);

    const response = await GET(request(), params);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      automation: { scheduleState: "NEVER_CONFIGURED", credentialState: "MISSING" },
      credential: null,
    });
    expect(mockPrisma.bniFetchSchedule.upsert).not.toHaveBeenCalled();
    expect(mockPrisma.bniFetchJob.create).not.toHaveBeenCalled();
  });

  it("applies the live credentials.read guard before status queries", async () => {
    mockAuthorize.mockResolvedValue({
      ok: false,
      response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }),
    });

    const response = await GET(request(), params);

    expect(response.status).toBe(403);
    expect(mockPrisma.bniFetchJob.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.bniFetchSchedule.findUnique).not.toHaveBeenCalled();
  });
});
