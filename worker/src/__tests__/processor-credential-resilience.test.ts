import { capturedClaim } from "./helpers/fake-job-db";
// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { BrowserManager } from "../browser/manager";

vi.mock("../db/prisma", () => ({
  prisma: {
    bniCredential: { findUnique: vi.fn(), update: vi.fn() },
    bniFetchHistory: { findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
    bniFetchJob: { findUnique: vi.fn() },
  },
}));
vi.mock("../config", () => ({
  config: {
    workerId: "worker-test",
    api: { baseUrl: "http://localhost:35431", workerApiKey: "test-key" },
    retry: { baseDelayMs: 60000, maxDelayMs: 900000, backoffMultiplier: 3 },
  },
}));
vi.mock("../utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock("../queue/poller", async (original) => ({
  ...(await original<typeof import("../queue/poller")>()),
  withClaimedJob: vi.fn(),
  completeJob: vi.fn(),
  rescheduleJob: vi.fn(),
}));
vi.mock("../browser/manager", () => ({ BrowserManager: class {} }));
vi.mock("../browser/bni-login", () => ({ loginToBniConnect: vi.fn(), isSessionValid: vi.fn() }));
vi.mock("../browser/report-download", () => ({ downloadReport: vi.fn() }));
vi.mock("../crypto/credentials", () => ({ decryptCredentials: vi.fn() }));

import { prisma } from "../db/prisma";
import { loginToBniConnect } from "../browser/bni-login";
import { decryptCredentials } from "../crypto/credentials";
import { processJob } from "../queue/processor";

const browserManager = { getPage: vi.fn(async () => ({})) } as unknown as BrowserManager;

function makeJob(triggerType: "SCHEDULED" | "VALIDATION") {
  const at = new Date("2026-12-03T06:00:00Z");
  return capturedClaim({
    id: "job-1",
    chapterId: "chapter-1",
    reportTypes: ["SPONSOR"],
    reportMonth: "2026-12",
    priority: 100,
    status: "PROCESSING",
    attempts: 1,
    maxAttempts: 3,
    lastError: null,
    scheduledFor: at,
    startedAt: at,
    completedAt: null,
    lockedAt: at,
    lockedBy: "worker-test",
    resultData: null,
    createdAt: at,
    updatedAt: at,
    triggeredBy: "user-1",
    triggerType,
    chapter: {
      id: "chapter-1",
      name: "Kronos",
      timezone: "Asia/Kolkata",
      meetingDay: "WEDNESDAY",
      slipCutoffDayOffset: -1,
      slipCutoffTimeOfDay: "21:30",
    },
  });
}

describe("processJob credential resilience on login failure", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(decryptCredentials).mockReturnValue({
      username: "user@example.com",
      password: "secret",
    });
    vi.mocked(prisma.bniCredential.update).mockResolvedValue({} as never);
  });

  test("preserves isValidated on TRANSIENT login failure for already-validated SCHEDULED job", async () => {
    vi.mocked(prisma.bniCredential.findUnique).mockResolvedValue({
      id: "cred-1",
      chapterId: "chapter-1",
      encryptedUsername: "enc-u",
      encryptedPassword: "enc-p",
      iv: "iv",
      isValidated: true,
    } as never);
    vi.mocked(loginToBniConnect).mockResolvedValue({
      success: false,
      error: "page.goto: Timeout 30000ms exceeded.",
      failureKind: "TRANSIENT",
    });

    const result = await processJob(makeJob("SCHEDULED"), browserManager);

    expect(result.success).toBe(false);
    expect(prisma.bniCredential.update).not.toHaveBeenCalled();
  });

  test("invalidates credentials on AUTH login failure for SCHEDULED job", async () => {
    vi.mocked(prisma.bniCredential.findUnique).mockResolvedValue({
      id: "cred-1",
      chapterId: "chapter-1",
      encryptedUsername: "enc-u",
      encryptedPassword: "enc-p",
      iv: "iv",
      isValidated: true,
    } as never);
    vi.mocked(loginToBniConnect).mockResolvedValue({
      success: false,
      error: "Invalid username or password",
      failureKind: "AUTH",
    });

    const result = await processJob(makeJob("SCHEDULED"), browserManager);

    expect(result.success).toBe(false);
    expect(prisma.bniCredential.update).toHaveBeenCalledWith({
      where: { id: "cred-1" },
      data: {
        isValidated: false,
        validationError: "Invalid username or password",
      },
    });
  });

  test("records login failure on VALIDATION job even for TRANSIENT login failure", async () => {
    vi.mocked(prisma.bniCredential.findUnique).mockResolvedValue({
      id: "cred-1",
      chapterId: "chapter-1",
      encryptedUsername: "enc-u",
      encryptedPassword: "enc-p",
      iv: "iv",
      isValidated: false,
    } as never);
    vi.mocked(loginToBniConnect).mockResolvedValue({
      success: false,
      error: "Login failed - timed out on login page",
      failureKind: "TRANSIENT",
    });

    const result = await processJob(makeJob("VALIDATION"), browserManager);

    expect(result.success).toBe(false);
    expect(prisma.bniCredential.update).toHaveBeenLastCalledWith({
      where: { id: "cred-1" },
      data: {
        isValidated: false,
        validationError: "Login failed - timed out on login page",
      },
    });
  });
});
