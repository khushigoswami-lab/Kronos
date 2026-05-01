"use client";

import { useState } from "react";
import { TEMPLATE_KEYS, type TemplateKey } from "@/lib/ppt/template-slots";
import { Modal, ModalActions, ModalButton, modalInputStyle } from "./Modal";

// New-layout dialog. Admin picks the templateKey (so the factory can seed
// the slot positions Python expects) and a friendly name. The name must
// be unique within the chapter; the server returns 409 if it isn't and
// we surface that inline.

export function NewLayoutDialog({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (input: {
    name: string;
    templateKey: TemplateKey;
  }) => Promise<void>;
}) {
  const [templateKey, setTemplateKey] = useState<TemplateKey>("multi_person");
  const [name, setName] = useState<string>("My multi-person layout");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!name.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({ name: name.trim(), templateKey });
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
        <Field label="Slide type">
          <select
            value={templateKey}
            onChange={(e) => {
              const next = e.target.value as TemplateKey;
              setTemplateKey(next);
              if (name.startsWith("My ")) {
                setName(`My ${next.replace(/_/g, " ")} layout`);
              }
            }}
            style={modalInputStyle}
          >
            {TEMPLATE_KEYS.map((k) => (
              <option key={k} value={k}>
                {k.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Name">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Give it a name"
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
