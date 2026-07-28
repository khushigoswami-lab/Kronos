"use client";

import { useState } from "react";
import { Modal, ModalActions, ModalButton, modalInputStyle } from "./Modal";
import {
  PPT_TEMPLATES,
  createPPTTemplateDocument,
  type PPTTemplateId,
} from "../lib/ppt-template-defaults";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";

export function NewLayoutDialog({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (input: { name: string; document?: MasterLayoutDocument }) => Promise<void>;
}) {
  const [name, setName] = useState<string>("");
  const [selectedTemplate, setSelectedTemplate] = useState<PPTTemplateId>("TITLE_SLIDE");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    const finalName = name.trim() || PPT_TEMPLATES.find((t) => t.id === selectedTemplate)?.name || "New Layout";
    setSubmitting(true);
    setError(null);
    try {
      const doc = createPPTTemplateDocument(selectedTemplate);
      await onSubmit({ name: finalName, document: doc });
      onClose();
    } catch (err) {
      setError((err as { message?: string })?.message ?? "Failed to create layout");
      setSubmitting(false);
    }
  };

  return (
    <Modal title="New Slide Layout" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!submitting) void handleSubmit();
        }}
      >
        <Field label="Layout Name">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={PPT_TEMPLATES.find((t) => t.id === selectedTemplate)?.name ?? "e.g. Title Slide"}
            autoFocus
            style={modalInputStyle}
          />
        </Field>

        <Field label="Choose Slide Layout Template">
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3, 1fr)",
              gap: 10,
              maxHeight: 320,
              overflowY: "auto",
              paddingRight: 4,
            }}
          >
            {PPT_TEMPLATES.map((tmpl) => {
              const active = selectedTemplate === tmpl.id;
              return (
                <div
                  key={tmpl.id}
                  onClick={() => {
                    setSelectedTemplate(tmpl.id);
                    if (!name.trim()) setName(tmpl.name);
                  }}
                  style={{
                    border: `2px solid ${active ? "var(--accent, #6366f1)" : "var(--border)"}`,
                    borderRadius: 6,
                    background: active ? "rgba(99, 102, 241, 0.1)" : "var(--raised)",
                    padding: 8,
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                    transition: "all 0.15s ease",
                  }}
                >
                  <div
                    style={{
                      width: "100%",
                      aspectRatio: "16 / 9",
                      borderRadius: 4,
                      overflow: "hidden",
                      background: "#0f172a",
                    }}
                    dangerouslySetInnerHTML={{
                      __html: `<svg viewBox="0 0 160 90" style="width:100%;height:100%;display:block">${tmpl.previewSvg}</svg>`,
                    }}
                  />
                  <div style={{ textAlign: "center" }}>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: active ? "var(--accent, #6366f1)" : "var(--text-primary)",
                        lineHeight: 1.2,
                      }}
                    >
                      {tmpl.name}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Field>

        {error ? (
          <p
            style={{
              marginTop: 8,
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
          <ModalButton type="submit" primary disabled={submitting}>
            {submitting ? "Creating Layout…" : "Create Layout"}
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
