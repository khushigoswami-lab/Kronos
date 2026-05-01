"use client";

import { useState } from "react";
import { Modal, ModalActions, ModalButton, modalInputStyle } from "./Modal";

// New-layout dialog. After the truly-blank pivot the slide-type dropdown
// is gone — every layout starts as a free-form blank canvas. Admins
// give it a name, hit Create, then design what they need. (Binding
// to per-meeting slide types happens later in slide-manager.)

export function NewLayoutDialog({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (input: { name: string }) => Promise<void>;
}) {
  const [name, setName] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!name.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({ name: name.trim() });
      onClose();
    } catch (err) {
      setError((err as { message?: string })?.message ?? "Failed to create");
      setSubmitting(false);
    }
  };

  return (
    <Modal title="New slide layout" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!submitting) void handleSubmit();
        }}
      >
        <Field label="Name">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Member of the week"
            autoFocus
            style={modalInputStyle}
          />
        </Field>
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
          <ModalButton onClick={onClose}>Cancel</ModalButton>
          <ModalButton type="submit" primary disabled={submitting || !name.trim()}>
            {submitting ? "Creating…" : "Create"}
          </ModalButton>
        </ModalActions>
      </form>
    </Modal>
  );
}

export function CopyLayoutDialog({
  initialName,
  onClose,
  onSubmit,
}: {
  initialName: string;
  onClose: () => void;
  onSubmit: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(`Copy of ${initialName}`);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!name.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(name.trim());
      onClose();
    } catch (err) {
      setError((err as { message?: string })?.message ?? "Failed to copy");
      setSubmitting(false);
    }
  };

  return (
    <Modal title="Duplicate layout" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!submitting) void handleSubmit();
        }}
      >
        <Field label="Name for the copy">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            style={modalInputStyle}
          />
        </Field>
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
          <ModalButton onClick={onClose}>Cancel</ModalButton>
          <ModalButton type="submit" primary disabled={submitting || !name.trim()}>
            {submitting ? "Copying…" : "Duplicate"}
          </ModalButton>
        </ModalActions>
      </form>
    </Modal>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label style={{ display: "block", marginBottom: 12 }}>
      <span
        style={{
          display: "block",
          fontSize: 11,
          fontWeight: 600,
          color: "var(--text-muted)",
          textTransform: "uppercase",
          letterSpacing: 0.5,
          marginBottom: 6,
        }}
      >
        {label}
      </span>
      {children}
    </label>
  );
}
