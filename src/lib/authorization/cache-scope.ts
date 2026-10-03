export type CacheScopeUser = {
  id?: string | null;
  role?: string | null;
  chapterId?: string | null;
  permissionRevision?: string | null;
};

/** A query-cache identity that changes for actor, role, chapter or live grant changes. */
export function actorCacheScope(
  user: CacheScopeUser | null | undefined,
  selectedChapterId?: string | null,
): string {
  if (!user?.id) return "anonymous";
  return [
    user.id,
    user.role ?? "none",
    user.chapterId ?? "none",
    selectedChapterId ?? user.chapterId ?? "none",
    user.permissionRevision ?? "unknown",
  ].join(":");
}

export function selectedChapterStorageKey(userId: string): string {
  return `selectedChapterId:${userId}`;
}
