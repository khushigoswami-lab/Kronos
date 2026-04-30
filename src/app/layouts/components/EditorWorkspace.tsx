"use client";

import { useLayoutDocument } from "../hooks/useLayoutDocument";
import { EditorCanvas } from "./EditorCanvas";
import { EditorRightRail } from "./EditorRightRail";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";
import type { EditorTool } from "../hooks/useEditorTool";

// Per-active-layout container. Re-mounted by the parent on layout switch
// (via `key` prop) so useLayoutDocument re-initializes cleanly with the
// new document. Edits to the previous active layout are not persisted —
// A2.4 introduces actual save endpoints + library-level state.

export function EditorWorkspace({
  theme,
  initialDocument,
  activeTool,
  onSelectTool,
  previewCount,
  onPreviewCountChange,
}: {
  theme: "dark" | "light";
  initialDocument: MasterLayoutDocument;
  activeTool: EditorTool;
  onSelectTool: (tool: EditorTool) => void;
  previewCount: number;
  onPreviewCountChange: (n: number) => void;
}) {
  const docState = useLayoutDocument(initialDocument);

  return (
    <>
      <EditorCanvas
        theme={theme}
        document={docState}
        activeTool={activeTool}
        onSelectTool={onSelectTool}
        previewCount={previewCount}
      />
      <EditorRightRail
        document={docState}
        previewCount={previewCount}
        onPreviewCountChange={onPreviewCountChange}
      />
    </>
  );
}
