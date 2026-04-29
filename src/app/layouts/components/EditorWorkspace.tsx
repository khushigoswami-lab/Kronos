"use client";

import { useLayoutDocument } from "../hooks/useLayoutDocument";
import { EditorCanvas } from "./EditorCanvas";
import { EditorRightRail } from "./EditorRightRail";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";

// Per-active-layout container. Re-mounted by the parent on layout switch
// (via `key` prop) so useLayoutDocument re-initializes cleanly with the
// new document. Edits to the previous active layout are not persisted —
// A2.4 introduces actual save endpoints + library-level state.

export function EditorWorkspace({
  theme,
  initialDocument,
}: {
  theme: "dark" | "light";
  initialDocument: MasterLayoutDocument;
}) {
  const docState = useLayoutDocument(initialDocument);

  return (
    <>
      <EditorCanvas theme={theme} document={docState} />
      <EditorRightRail document={docState} />
    </>
  );
}
