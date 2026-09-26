/**
 * Resolve which BNI Connect chapter name to select/verify during fetch.
 * Display chapter name (e.g. Test_Kronos) can differ from the BNI Connect
 * chapter (e.g. Kronos) when `bniConnectChapterName` is set on credentials.
 */
export function resolveBniConnectChapterName(
  chapterDisplayName: string,
  bniConnectChapterName?: string | null
): string {
  const override = bniConnectChapterName?.trim();
  if (override) return override;
  return chapterDisplayName.trim();
}
