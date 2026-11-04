/**
 * The one mutation key shared by every write that changes what the Assignments page shows for a chapter:
 * saving assignments, every role change (src/hooks/useRoleDefinitions.ts) and applying or undoing slide links
 * (src/hooks/useRoleSlideLinks.ts). The Assignments page counts only mutations with this key, so an unrelated
 * pending mutation on the shared query client (for example the notification bell's mark-as-read) can never
 * disable Export CSV or Print.
 */
export function assignmentWriteKey(chapterId: string | null | undefined) {
  return ["assignment-writes", chapterId ?? ""] as const;
}
