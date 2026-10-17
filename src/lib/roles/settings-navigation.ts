import type { Session } from "next-auth";

/** Non-administrative / tenure roles that do not confer Settings navigation access. */
const NON_ADMIN_DESIGNATIONS = new Set(["extended-lt"]);

/** Navigation only: server authorization remains responsible for direct requests. */
export function maySeeSettingsNavigation(
  user: Pick<Session["user"], "role" | "designations"> | null | undefined,
): boolean {
  if (!user) return false;
  if (user.role !== "LT_MEMBER") return true;

  const designations = (user.designations ?? []).filter((slug) => !NON_ADMIN_DESIGNATIONS.has(slug));
  const isShowrunnerOnly = designations.length > 0 && designations.every((slug) => slug === "showrunner");
  return !isShowrunnerOnly;
}
