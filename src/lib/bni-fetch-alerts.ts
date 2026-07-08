import { sendFetchFailureAlertEmail, sendFetchRecoveryAlertEmail } from "@/lib/email";
import type { BniReportType } from "@prisma/client";

export async function checkFetchTransitionAndAlert(params: {
  chapterId: string;
  chapterName: string;
  reportType: BniReportType;
  previousSuccess: boolean | null; // null = no prior history row exists
  currentSuccess: boolean;
  errorMessage: string | null;
}): Promise<void> {
  const { chapterName, reportType, previousSuccess, currentSuccess, errorMessage } = params;

  // Transition: (working or never-run) -> failing
  if (previousSuccess !== false && !currentSuccess) {
    await sendFetchFailureAlertEmail(chapterName, reportType, errorMessage);
    return;
  }

  // Transition: failing -> working again
  if (previousSuccess === false && currentSuccess) {
    await sendFetchRecoveryAlertEmail(chapterName, reportType);
  }
}
