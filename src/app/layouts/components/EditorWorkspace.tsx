"use client";

import { useEffect } from "react";
import { useLayoutDocument } from "../hooks/useLayoutDocument";
import { EditorCanvas } from "./EditorCanvas";
import { EditorRightRail } from "./EditorRightRail";
import { CanvasTopToolbar } from "./CanvasTopToolbar";
import type {
  MasterLayoutDocument,
  LayoutElement,
  ImageElement,
} from "@/lib/ppt/master-layout";
import type { EditorTool } from "../hooks/useEditorTool";

// Per-active-layout container. Re-mounted by the parent on layout switch
// (via `key` prop) so useLayoutDocument re-initializes cleanly with the
// new document. Edits to the previous active layout are not persisted —
// A2.9 introduces actual save endpoints + library-level state.

const INSERTED_IMG_W = 4; // inches — sensible default for inserted images
const INSERTED_IMG_H = 3;

export function EditorWorkspace({
  theme,
  initialDocument,
  activeTool,
  onSelectTool,
  previewCount,
  onPreviewCountChange,
  pendingAssetId,
  onPendingAssetConsumed,
  onInsertAsset,
}: {
  theme: "dark" | "light";
  initialDocument: MasterLayoutDocument;
  activeTool: EditorTool;
  onSelectTool: (tool: EditorTool) => void;
  previewCount: number;
  onPreviewCountChange: (n: number) => void;
  pendingAssetId: string | null;
  onPendingAssetConsumed: () => void;
  onInsertAsset: (assetId: string) => void;
}) {
  const docState = useLayoutDocument(initialDocument);
  const { addElement, setSelection } = docState;

  // When the user clicks an asset thumbnail, the parent stages its id here.
  // Consume it by adding a new image element at slide center, then clearing
  // the staging slot so subsequent clicks of the same asset still trigger.
  useEffect(() => {
    if (!pendingAssetId) return;
    const slideW = initialDocument.size.w;
    const slideH = initialDocument.size.h;
    const newEl: ImageElement = {
      id: `el-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      type: "image",
      bbox: {
        x: (slideW - INSERTED_IMG_W) / 2,
        y: (slideH - INSERTED_IMG_H) / 2,
        w: INSERTED_IMG_W,
        h: INSERTED_IMG_H,
      },
      assetId: pendingAssetId,
    };
    addElement(newEl as LayoutElement);
    setSelection(newEl.id);
    onPendingAssetConsumed();
  }, [pendingAssetId, addElement, setSelection, onPendingAssetConsumed, initialDocument.size]);

  return (
    <>
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          minHeight: 0,
          minWidth: 0,
        }}
      >
        <CanvasTopToolbar
          activeTool={activeTool}
          onSelectTool={onSelectTool}
          document={docState}
        />
        <EditorCanvas
          theme={theme}
          document={docState}
          activeTool={activeTool}
          onSelectTool={onSelectTool}
          previewCount={previewCount}
        />
      </div>
      <EditorRightRail
        document={docState}
        previewCount={previewCount}
        onPreviewCountChange={onPreviewCountChange}
        onInsertAsset={onInsertAsset}
      />
    </>
  );
}
