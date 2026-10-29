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

  it("returns bounded error summaries without stored credential or provider text", async () => {
    const marker = "secret-provider-token-should-never-reach-browser";
    mockPrisma.bniFetchJob.findFirst.mockResolvedValue({
      id: "job-a",
      status: "PROCESSING",
      reportTypes: ["PALMS"],
      createdAt: new Date("2026-10-03T00:00:00.000Z"),
      startedAt: null,
      attempts: 2,
      lastError: marker,
    });
    mockPrisma.bniFetchHistory.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        success: false,
        completedAt: new Date("2026-10-03T00:00:00.000Z"),
        createdAt: new Date("2026-10-03T00:00:00.000Z"),
        reportMonth: "2026-10",
        errorMessage: marker,
      });
    mockPrisma.bniCredential.findUnique.mockResolvedValue({
      isValidated: false,
      lastValidatedAt: null,
      validationError: marker,
    });

    const response = await GET(request(), params);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(JSON.stringify(json)).not.toContain(marker);
    expect(json).toMatchObject({
      automation: { credentialState: "INVALID" },
      activeJob: {
        status: "PROCESSING",
        error: {
          hasError: true,
          errorCode: "FETCH_JOB_ERROR",
          operatorDescription: expect.any(String),
        },
      },
      lastFetchByType: {
        PALMS: {
          success: false,
          error: {
            hasError: true,
            errorCode: "FETCH_FAILED",
            operatorDescription: expect.any(String),
          },
        },
      },
      credential: {
        isValidated: false,
        error: {
          hasError: true,
          errorCode: "CREDENTIAL_VALIDATION_FAILED",
          operatorDescription: expect.any(String),
        },
      },
    });
  });

  it("surfaces a newer settled fetch failure instead of masking it behind a stale success", async () => {
    mockPrisma.bniFetchHistory.findFirst
      .mockResolvedValueOnce({
        success: true,
        completedAt: new Date("2026-10-19T11:25:58.000Z"),
        createdAt: new Date("2026-10-19T11:25:58.000Z"),
        reportMonth: "2026-10",
        errorMessage: null,
      })
      .mockResolvedValueOnce({
        success: false,
        completedAt: new Date("2026-10-29T00:01:28.000Z"),
        createdAt: new Date("2026-10-29T00:01:15.000Z"),
        reportMonth: "2026-10",
        errorMessage: "Sponsor result type or intended parameters mismatch",
      });

    const response = await GET(request(), params);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.lastFetchByType.PALMS).toMatchObject({
      success: false,
      completedAt: "2026-10-29T00:01:28.000Z",
      error: {
        hasError: true,
        errorCode: "FETCH_FAILED",
      },
    });
  });

  it("orders history by createdAt and id desc so a null-completedAt success never hides a newer failure", async () => {
    mockPrisma.bniFetchHistory.findFirst
      .mockResolvedValueOnce({
        jobId: "job-old",
        success: true,
        completedAt: null,
        createdAt: new Date("2026-10-19T11:25:58.000Z"),
        reportMonth: "2026-10",
        errorMessage: null,
      })
      .mockResolvedValueOnce({
        jobId: "job-new",
        success: false,
        completedAt: new Date("2026-10-29T00:01:28.000Z"),
        createdAt: new Date("2026-10-29T00:01:15.000Z"),
        reportMonth: "2026-10",
        errorMessage: "Sponsor result type or intended parameters mismatch",
      });

    const response = await GET(request(), params);
    const json = await response.json();

    expect(mockPrisma.bniFetchHistory.findFirst).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
    );
    expect(mockPrisma.bniFetchHistory.findFirst).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
    );
    expect(json.lastFetchByType.PALMS).toMatchObject({
      success: false,
      completedAt: "2026-10-29T00:01:28.000Z",
    });
  });

  it("surfaces a failed attempt when its createdAt ties with lastSuccess", async () => {
    const tiedAt = new Date("2026-10-29T00:01:15.000Z");
    mockPrisma.bniFetchHistory.findFirst
      .mockResolvedValueOnce({
        jobId: "job-1",
        success: true,
        completedAt: tiedAt,
        createdAt: tiedAt,
        reportMonth: "2026-10",
        errorMessage: null,
      })
      .mockResolvedValueOnce({
        jobId: "job-2",
        success: false,
        completedAt: tiedAt,
        createdAt: tiedAt,
        reportMonth: "2026-10",
        errorMessage: "Sponsor result type or intended parameters mismatch",
      });

    const response = await GET(request(), params);
    const json = await response.json();

    expect(json.lastFetchByType.PALMS).toMatchObject({
      success: false,
      completedAt: tiedAt.toISOString(),
    });
  });

  it("shows the previous settled attempt (including failures) when the active job has a scraped attempt awaiting processing", async () => {
    mockPrisma.bniFetchJob.findFirst.mockResolvedValue({
      id: "job-active",
      status: "PROCESSING",
      reportTypes: ["PALMS"],
      createdAt: new Date("2026-10-29T01:00:00.000Z"),
      startedAt: new Date("2026-10-29T01:00:01.000Z"),
      attempts: 1,
      lastError: null,
    });
    mockPrisma.bniFetchHistory.findFirst
      .mockResolvedValueOnce({
        jobId: "job-old-success",
        success: true,
        completedAt: new Date("2026-10-19T11:25:58.000Z"),
        createdAt: new Date("2026-10-19T11:25:58.000Z"),
        reportMonth: "2026-10",
        errorMessage: null,
      })
      .mockResolvedValueOnce({
        jobId: "job-active",
        success: false,
        completedAt: new Date("2026-10-29T01:00:10.000Z"),
        createdAt: new Date("2026-10-29T01:00:02.000Z"),
        reportMonth: "2026-10",
        errorMessage: "Report downloaded; awaiting processing completion",
      })
      .mockResolvedValueOnce({
        jobId: "job-prev-failed",
        success: false,
        completedAt: new Date("2026-10-28T12:00:10.000Z"),
        createdAt: new Date("2026-10-28T12:00:00.000Z"),
        reportMonth: "2026-10",
        errorMessage: "Ambiguous report selection in Chapter Reports list",
      });

    const response = await GET(request(), params);
    const json = await response.json();

    expect(json.lastFetchByType.PALMS).toMatchObject({
      success: false,
      completedAt: "2026-10-28T12:00:10.000Z",
    });
  });

  it("does not hide a failed attempt with null completedAt when an unrelated active job is running", async () => {
    mockPrisma.bniFetchJob.findFirst.mockResolvedValue({
      id: "job-unrelated",
      status: "PROCESSING",
      reportTypes: ["PALMS"],
      createdAt: new Date("2026-10-29T02:00:00.000Z"),
      startedAt: new Date("2026-10-29T02:00:01.000Z"),
      attempts: 1,
      lastError: null,
    });
    mockPrisma.bniFetchHistory.findFirst
      .mockResolvedValueOnce({
        jobId: "job-old-success",
        success: true,
        completedAt: new Date("2026-10-19T11:25:58.000Z"),
        createdAt: new Date("2026-10-19T11:25:58.000Z"),
        reportMonth: "2026-10",
        errorMessage: null,
      })
      .mockResolvedValueOnce({
        jobId: "job-failed",
        success: false,
        completedAt: null,
        createdAt: new Date("2026-10-29T01:00:00.000Z"),
        reportMonth: "2026-10",
        errorMessage: "Report fetch started; awaiting completion",
      });

    const response = await GET(request(), params);
    const json = await response.json();

    expect(json.lastFetchByType.PALMS).toMatchObject({
      success: false,
      completedAt: "2026-10-29T01:00:00.000Z",
    });
  });
});
