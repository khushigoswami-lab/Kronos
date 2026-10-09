"use client";

import { useCallback, useState } from "react";

/** All editor close paths share this guard; dismissing the dialog keeps the draft. */
export function useConfirmDiscard(isDirty: boolean, onDiscard: () => void) {
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const cancelDiscard = useCallback(() => setShowConfirmDialog(false), []);

  function requestClose() {
    if (isDirty) setShowConfirmDialog(true);
    else onDiscard();
  }

  function confirmDiscard() {
    setShowConfirmDialog(false);
    onDiscard();
  }

  return { showConfirmDialog, requestClose, confirmDiscard, cancelDiscard };
}
