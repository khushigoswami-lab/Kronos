const DATE_FIELDS = new Set(["joinDate", "dateOfBirth"]);

function toDateOnly(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  const s = String(value);
  // Accepts "YYYY-MM-DD" or "YYYY-MM-DDT..." — take the date portion only.
  return s.slice(0, 10);
}

/**
 * Returns a map of { field: boolean } where true means the submitted value
 * differs from the current profile value. Only fields present in submittedData
 * are included in the result.
 */
export function computeSubmissionDiff(
  submittedData: Record<string, unknown>,
  currentProfile: Record<string, unknown>,
): Record<string, boolean> {
  const diff: Record<string, boolean> = {};
  for (const field of Object.keys(submittedData)) {
    const submitted = submittedData[field];
    const current = currentProfile[field] ?? null;

    if (DATE_FIELDS.has(field)) {
      diff[field] = toDateOnly(submitted) !== toDateOnly(current);
    } else {
      diff[field] = JSON.stringify(submitted) !== JSON.stringify(current);
    }
  }
  return diff;
}
