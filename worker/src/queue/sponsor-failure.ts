import type { DownloadResult } from "../browser/report-download";

/** Rejected candidate transport is separate from successful report import. */
export async function submitRejectedSponsorDownload(
  result: DownloadResult,
  submit: (html: string, diagnosticOnly: true) => Promise<unknown>,
): Promise<void> {
  const html = result.rejectedSponsorHtml;
  // Clear before awaiting transport: result snapshots never retain private HTML.
  delete result.rejectedSponsorHtml;
  if (result.reportType === "SPONSOR" && !result.success && html) await submit(html, true);
}
