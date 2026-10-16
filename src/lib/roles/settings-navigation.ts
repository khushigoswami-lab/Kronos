import type { Session } from "next-auth";

/** Navigation only: server authorization remains responsible for direct requests. */
export function maySeeSettingsNavigation(
  user: Pick<Session["user"], "role" | "designations"> | null | undefined,
): boolean {
  if (!user) return false;
  if (user.role !== "LT_MEMBER") return true;

  const designations = user.designations ?? [];
  const isShowrunnerOnly = designations.length > 0 && designations.every((slug) => slug === "showrunner");
  return !isShowrunnerOnly;
}
