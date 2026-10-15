import { isPlausibleReportChapterName, type ValidationResult } from "./validator";

/** Slips defines the active roster, so distinct containing labels must never match. */
export function validateSlipsChapterName(reportName: string, configuredName: string): ValidationResult {
  // BNI's optional label prefix, case and whitespace are formatting only.
  // Keep punctuation and all name words: no inferred chapter aliases.
  const normalize = (name: string) => name.trim().replace(/^BNI\s+/i, "").replace(/\s+/g, " ").toLowerCase();
  if (isPlausibleReportChapterName(reportName) && isPlausibleReportChapterName(configuredName)
    && normalize(reportName) !== "" && normalize(reportName) === normalize(configuredName)) {
    return { isValid: true, errors: [], warnings: [] };
  }
  return { isValid: false, warnings: [], errors: [{ field: "chapterName", severity: "error",
    message: reportName
      ? `Chapter name in report ("${reportName}") does not match expected chapter ("${configuredName}"). This may be the wrong file.`
      : `Could not extract chapter name from report (expected "${configuredName}"). Refusing to import without chapter verification.`,
  }] };
}
