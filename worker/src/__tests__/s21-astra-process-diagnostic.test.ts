import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
vi.mock("../config", () => ({ config: { workerId: "synthetic-worker", api: { workerApiKey: "synthetic-key", baseUrl: "http://127.0.0.1:1" } } }));
vi.mock("../db/prisma", () => ({ prisma: {
  bniCredential: { findUnique: vi.fn(async () => ({ id: "synthetic-credential" })), update: vi.fn(async () => ({})) },
  bniFetchHistory: { findMany: vi.fn(async () => []), create: vi.fn(async () => ({})) },
  bniFetchJob: { findUnique: vi.fn(async () => ({ resultData: null })) },
} }));
vi.mock("../utils/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../queue/poller", () => ({ completeJob: vi.fn(), rescheduleJob: vi.fn() }));
vi.mock("../browser/manager", () => ({ BrowserManager: class {} }));
vi.mock("../browser/bni-login", () => ({ loginToBniConnect: vi.fn(async () => ({ success: true })), isSessionValid: vi.fn(async () => true) }));
vi.mock("../browser/report-download", () => ({ downloadReport: vi.fn() }));
vi.mock("../crypto/credentials", () => ({ decryptCredentials: () => ({ username: "synthetic", password: "synthetic" }) }));
import { processJob } from "../queue/processor";
import { downloadReport } from "../browser/report-download";
import type { BrowserManager } from "../browser/manager";
import type { ClaimedJob } from "../queue/poller";
const wrong = readFileSync(resolve("src/lib/import/__tests__/fixtures/s2-1/failed-staging.html"), "utf8");
afterEach(() => vi.unstubAllGlobals());
describe("S21 processor failure-to-diagnostic wiring (all boundaries in memory)", () => {
  it("transports the captured wrong report with diagnosticOnly=true and keeps the fetch failed", async () => {
    vi.mocked(downloadReport).mockResolvedValue({ success: false, reportType: "SPONSOR", error: "Sponsor result type or intended parameters mismatch", rejectedSponsorHtml: wrong });
    const send = vi.fn(async () => ({ ok: true, json: async () => ({ success: false, errors: ["diagnostic capture only"] }) }));
    vi.stubGlobal("fetch", send);
    const job = { id: "11111111-1111-4111-8111-111111111111", chapterId: "chapter-1", reportTypes: ["SPONSOR"], reportMonth: "2026-10", triggerType: "MANUAL", resultData: null,
      chapter: { name: "Fixture Chapter", meetingDay: "WEDNESDAY", timezone: "Asia/Kolkata", slipCutoffDayOffset: -1, slipCutoffTimeOfDay: "21:30" },
    } as unknown as ClaimedJob;
    const result = await processJob(job, { getPage: async () => ({}) } as unknown as BrowserManager);
    expect(result.success).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
    const [url, request] = vi.mocked(globalThis.fetch).mock.calls[0];
    expect(url).toBe("http://127.0.0.1:1/api/internal/bni-fetch/submit");
    expect(JSON.parse(request!.body as string)).toMatchObject({ jobId: job.id, reportType: "SPONSOR", htmlContent: wrong, diagnosticOnly: true, workerId: "synthetic-worker" });
    expect(result.results.get("SPONSOR")).not.toHaveProperty("rejectedSponsorHtml");
    expect(result.results.get("SPONSOR")).not.toHaveProperty("htmlContent");
  });
});
