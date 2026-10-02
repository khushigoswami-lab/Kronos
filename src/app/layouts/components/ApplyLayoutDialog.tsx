"use client";

import { useState } from "react";
import { Modal, ModalActions, ModalButton } from "./Modal";

// Confirm dialog for "Apply to all slides" (MR-C). Mirrors NewLayoutDialog /
// CopyLayoutDialog's Modal-based pattern rather than shadcn's AlertDialog —
// this editor doesn't use shadcn primitives anywhere (own dark/light CSS
// theme via editor-theme.css) and this plan introduces no new dependencies,
// so @radix-ui/react-alert-dialog is not an option here.
//
// Confirming calls the MR-B PATCH endpoint via the caller's onConfirm —
// this dialog owns no mutation logic itself, only the copy + local pending
// state, matching the existing dialogs in this folder.
export function ApplyLayoutDialog({
  layoutName,
  onClose,
  onConfirm,
}: {
  layoutName: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError((err as { message?: string })?.message ?? "Failed to apply layout");
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={`Use "${layoutName}" for all your slides?`}
      onClose={onClose}
      width={440}
    >
      <p style={{ margin: 0, color: "var(--text-secondary)", lineHeight: 1.5 }}>
        This will make &ldquo;{layoutName}&rdquo; your chapter&rsquo;s active
        theme and switches the chapter&rsquo;s PPT Layout Option to Custom — every slide, including ones you haven&rsquo;t created yet,
        will use it unless you&rsquo;ve customized that slide individually.
        Continue?
      </p>
      {error ? (
        <p
          style={{
            marginTop: 12,
            color: "var(--danger)",
            fontSize: 12,
            fontStyle: "italic",
          }}
        >
          {error}
        </p>
      ) : null}
      <ModalActions>
        <ModalButton onClick={onClose} disabled={submitting}>
          Cancel
        </ModalButton>
        <ModalButton onClick={handleConfirm} primary disabled={submitting}>
          {submitting ? "Applying…" : "Apply to all slides"}
        </ModalButton>
      </ModalActions>
    </Modal>
  );
}
