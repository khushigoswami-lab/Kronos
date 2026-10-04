// /layouts — PPT Master Slide Editor (Phase A2)
//
// Full-viewport studio editor. Lives outside the (dashboard) route group so
// it doesn't inherit the standard sidebar+main shell — the editor is
// intentionally immersive (no app navbar). A "Back to dashboard" affordance
// lives in the editor's own toolbar.
//
// See docs/plans/2026-04-29-ppt-master-slide-editor.md.

import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { LayoutsEditor } from "./LayoutsEditor";
import { parseSlideManagerOrigin } from "./lib/slide-manager-context";

export const dynamic = "force-dynamic";

export default async function LayoutsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth();
  if (!session?.user) {
    redirect("/login?callbackUrl=/layouts");
  }
  const sp = searchParams ? await searchParams : undefined;
  const slideManagerOrigin = parseSlideManagerOrigin(sp);

  return (
    <LayoutsEditor
      currentUser={{
        id: session.user.id ?? "",
        role: session.user.role ?? "CHAPTER_ADMIN",
        chapterId: session.user.chapterId ?? null,
        permissionRevision: session.user.permissionRevision ?? "unknown",
        designations: session.user.designations ?? [],
      }}
      initialLayoutId={slideManagerOrigin?.layoutId ?? (typeof sp?.layoutId === "string" ? sp.layoutId : undefined)}
      slideManagerOrigin={slideManagerOrigin}
    />
  );
}
