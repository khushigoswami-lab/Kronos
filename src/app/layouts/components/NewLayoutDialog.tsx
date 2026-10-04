"use client";

import React, { useState } from "react";
import { Modal, ModalActions, ModalButton, modalInputStyle } from "./Modal";
import {
  MANAGED_LAYOUT_CATEGORIES,
  MANAGED_LAYOUT_CATALOG,
  managedLayoutsForTemplate,
  createManagedLayoutDocument,
  type ManagedLayoutCategory,
  type ManagedLayoutCatalogEntry,
} from "@/lib/ppt/managed-layout-catalog";
import {
  SLIDE_W_INCHES,
  SLIDE_H_INCHES,
  type MasterLayoutDocument,
} from "@/lib/ppt/master-layout";
import { ManagedLayoutThumbnail } from "./ManagedLayoutThumbnail";

const BLANK_LAYOUT_DOCUMENT: MasterLayoutDocument = {
  version: 1,
  size: { w: SLIDE_W_INCHES, h: SLIDE_H_INCHES, unit: "in" },
  background: { type: "color", value: "#FFFFFF" },
  elements: [],
  slots: [],
};

export function NewLayoutDialog({
  onClose,
  onSubmit,
  templateKey,
}: {
  onClose: () => void;
  onSubmit: (input: { name: string; document?: MasterLayoutDocument }) => Promise<void>;
  templateKey?: string | null;
}) {
  const compatibleChoices = templateKey ? managedLayoutsForTemplate(templateKey) : null;
  const [typedName, setTypedName] = useState<string>("");
  const [activeCategory, setActiveCategory] = useState<ManagedLayoutCategory>("titles");
  const [selectedChoiceId, setSelectedChoiceId] = useState<string>(() => {
    if (compatibleChoices) {
      return compatibleChoices[0]?.id ?? "";
    }
    const firstTitles = MANAGED_LAYOUT_CATALOG.find((c) => c.category === "titles");
    return firstTitles?.id ?? "";
  });
  const [isCustomBlank, setIsCustomBlank] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentChoices = compatibleChoices ?? MANAGED_LAYOUT_CATALOG.filter((c) => c.category === activeCategory);

  const selectedChoice = !isCustomBlank
    ? (currentChoices.find((c) => c.id === selectedChoiceId) ?? currentChoices[0] ?? null)
    : null;

  const handleSelectCategory = (catId: ManagedLayoutCategory) => {
    setActiveCategory(catId);
    setIsCustomBlank(false);
    const firstOfCat = MANAGED_LAYOUT_CATALOG.find((c) => c.category === catId);
    if (firstOfCat) {
      setSelectedChoiceId(firstOfCat.id);
    }
  };

  const handleSelectChoice = (choice: ManagedLayoutCatalogEntry) => {
    setSelectedChoiceId(choice.id);
    setIsCustomBlank(false);
  };

  const handleSelectBlank = () => {
    setIsCustomBlank(true);
  };

  const handleSubmit = async () => {
    if (submitting || (!isCustomBlank && !selectedChoice)) return;
    const defaultName = isCustomBlank ? "Blank Layout" : (selectedChoice?.name ?? "New Layout");
    const finalName = typedName.trim() || defaultName;
    setSubmitting(true);
    setError(null);
    try {
      const doc = isCustomBlank
        ? BLANK_LAYOUT_DOCUMENT
        : selectedChoice
          ? createManagedLayoutDocument(selectedChoice.id)
          : undefined;
      await onSubmit({ name: finalName, document: doc });
      onClose();
    } catch (err) {
      setError((err as { message?: string })?.message ?? "Failed to create layout");
      setSubmitting(false);
    }
  };

  return (
    <Modal title="New Slide Layout" onClose={onClose} width={540}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!submitting) void handleSubmit();
        }}
      >
        <Field label="Layout Name">
          <input
            type="text"
            value={typedName}
            onChange={(e) => setTypedName(e.target.value)}
            placeholder={isCustomBlank ? "Blank Layout" : (selectedChoice?.name ?? "e.g. Title Slide")}
            autoFocus
            style={modalInputStyle}
          />
        </Field>

        {!templateKey && (
          <div style={{ marginBottom: 12 }}>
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
              Category
            </span>
            <div
              role="group"
              aria-label="Layout Categories"
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 6,
              }}
            >
              {MANAGED_LAYOUT_CATEGORIES.map((cat) => {
                const active = cat.id === activeCategory && !isCustomBlank;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => handleSelectCategory(cat.id)}
                    aria-pressed={active ? "true" : "false"}
                    style={{
                      padding: "6px 12px",
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 500,
                      background: active ? "var(--accent, #6366f1)" : "var(--raised, rgba(255, 255, 255, 0.05))",
                      color: active ? "#ffffff" : "var(--text-primary)",
                      border: `1px solid ${active ? "var(--accent, #6366f1)" : "var(--border)"}`,
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                    }}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <Field label={templateKey ? "Compatible Slide Layouts" : "Choose Slide Layout Template"}>
          {compatibleChoices && compatibleChoices.length === 0 ? (
            <div
              style={{
                padding: "16px 12px",
                textAlign: "center",
                fontSize: 12,
                color: "var(--text-muted)",
                background: "var(--raised, rgba(255, 255, 255, 0.04))",
                borderRadius: 6,
                border: "1px solid var(--border)",
              }}
            >
              No managed layouts are available for this slide type ({templateKey}).
            </div>
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(2, 1fr)",
                gap: 10,
                maxHeight: 280,
                overflowY: "auto",
                paddingRight: 4,
              }}
            >
              {currentChoices.map((choice) => {
                const isSelected = selectedChoice?.id === choice.id && !isCustomBlank;
                const descriptionId = `managed-layout-description-${choice.id}`;
                return (
                  <button
                    key={choice.id}
                    type="button"
                    aria-pressed={isSelected ? "true" : "false"}
                    aria-label={choice.name}
                    aria-describedby={descriptionId}
                    onClick={() => handleSelectChoice(choice)}
                    style={{
                      border: `2px solid ${isSelected ? "var(--accent, #6366f1)" : "var(--border)"}`,
                      borderRadius: 6,
                      background: isSelected ? "rgba(99, 102, 241, 0.1)" : "var(--raised)",
                      padding: 8,
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                      textAlign: "left",
                      color: "inherit",
                      font: "inherit",
                      transition: "all 0.15s ease",
                    }}
                  >
                    <div
                      style={{
                        width: "100%",
                        aspectRatio: "16 / 9",
                        borderRadius: 4,
                        overflow: "hidden",
                        background: choice.variant === "full-slide" ? "#000000" : "#ffffff",
                        boxShadow: "0 1px 2px rgba(0, 0, 0, 0.1)",
                      }}
                    >
                      <ManagedLayoutThumbnail catalogId={choice.id} />
                    </div>
                    <div style={{ textAlign: "center", width: "100%" }}>
                      <div
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          color: isSelected ? "var(--accent, #6366f1)" : "var(--text-primary)",
                          lineHeight: 1.2,
                        }}
                      >
                        {choice.name}
                      </div>
                      <div
                        id={descriptionId}
                        style={{
                          marginTop: 3,
                          fontSize: 10,
                          lineHeight: 1.3,
                          color: "var(--text-muted)",
                        }}
                      >
                        {choice.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Field>

        {selectedChoice?.variant === "full-slide" && (
          <div
            role="note"
            style={{
              marginTop: -4,
              marginBottom: 12,
              padding: "8px 12px",
              borderRadius: 6,
              background: "var(--surface-raised, rgba(255, 255, 255, 0.04))",
              border: "1px solid var(--border)",
              fontSize: 12,
              color: "var(--text-muted)",
              lineHeight: 1.4,
            }}
          >
            Full-slide layout fills the entire slide. Chapter header, footer, and logos are hidden.
          </div>
        )}

        <div style={{ marginTop: 8, marginBottom: 12 }}>
          <details style={{ fontSize: 12 }}>
            <summary
              style={{
                cursor: "pointer",
                color: "var(--text-muted)",
                fontWeight: 500,
                userSelect: "none",
                padding: "4px 0",
              }}
            >
              Advanced options
            </summary>
            <div style={{ marginTop: 8 }}>
              <button
                type="button"
                aria-pressed={isCustomBlank ? "true" : "false"}
                aria-label="Blank layout"
                onClick={handleSelectBlank}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: 8,
                  width: "100%",
                  borderRadius: 6,
                  background: isCustomBlank ? "rgba(99, 102, 241, 0.1)" : "var(--raised)",
                  border: `2px solid ${isCustomBlank ? "var(--accent, #6366f1)" : "var(--border)"}`,
                  cursor: "pointer",
                  color: "inherit",
                  font: "inherit",
                  textAlign: "left",
                }}
              >
                <div
                  style={{
                    width: 48,
                    height: 27,
                    aspectRatio: "16 / 9",
                    background: "#ffffff",
                    border: "1px solid var(--border)",
                    borderRadius: 3,
                    flexShrink: 0,
                  }}
                />
                <div>
                  <div
                    style={{
                      fontWeight: 600,
                      fontSize: 12,
                      color: isCustomBlank ? "var(--accent, #6366f1)" : "var(--text-primary)",
                    }}
                  >
                    Blank layout
                  </div>
                  <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                    Empty canvas for a custom design
                  </div>
                </div>
              </button>
            </div>
          </details>
        </div>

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
          <ModalButton type="submit" primary disabled={submitting || (!isCustomBlank && !selectedChoice)}>
            {submitting ? "Creating Layout." : "Create Layout"}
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
  const [name, setName] = useState(initialName);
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
            {submitting ? "Copying." : "Duplicate"}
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
