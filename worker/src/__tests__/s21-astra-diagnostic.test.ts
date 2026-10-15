import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { DownloadResult } from "../browser/report-download";
import { submitRejectedSponsorDownload } from "../queue/sponsor-failure";
const wrong = readFileSync(resolve("src/lib/import/__tests__/fixtures/s2-1/failed-staging.html"), "utf8");
describe("S21 rejected download diagnostic transport", () => {
  it("sends the exact captured visitor payload only as diagnostic and removes it from results", async () => {
    const result: DownloadResult = { reportType: "SPONSOR", success: false, rejectedSponsorHtml: wrong };
    const send = vi.fn(async (html: string) => {
      expect(result).not.toHaveProperty("rejectedSponsorHtml");
      expect(html).toBe(wrong);
    });
    await submitRejectedSponsorDownload(result, send);
    expect(send).toHaveBeenCalledExactlyOnceWith(wrong, true);
    expect(result).not.toHaveProperty("htmlContent");
    expect(result.success).toBe(false);
  });
  it("clears transient HTML even when the diagnostic transport fails", async () => {
    const result: DownloadResult = { reportType: "SPONSOR", success: false, rejectedSponsorHtml: wrong };
    await expect(submitRejectedSponsorDownload(result, async () => { throw new Error("offline synthetic rejection"); })).rejects.toThrow();
    expect(result).not.toHaveProperty("rejectedSponsorHtml");
  });
  it.each(["PALMS", "SLIPS_AUDIT"] as const)("cannot use diagnostic transport for %s", async reportType => {
    const send = vi.fn();
    await submitRejectedSponsorDownload({ reportType, success: false, rejectedSponsorHtml: wrong }, send);
    expect(send).not.toHaveBeenCalled();
  });
});
