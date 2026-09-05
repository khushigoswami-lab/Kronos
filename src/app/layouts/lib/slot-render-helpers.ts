const MOCK_TEXT_BY_KIND: Record<"title" | "subtitle" | "body" | "names", string> = {
  title: "Slide Title",
  subtitle: "Subtitle copy goes here",
  body:
    "Body text — fills with slide content at generation time. Admins set " +
    "default font, color, and alignment here.",
  names: "Member Name",
};

/** Resolves what SlotMockText should display: the admin's own preview-text
 * override when set, otherwise the generic per-kind mock string. This is
 * a preview-only string — it never reaches the real PPTX export, which
 * fills slots with actual per-meeting data at generation time. */
export function resolveSlotPreviewText(slot: {
  kind: "title" | "subtitle" | "body" | "names";
  text?: string;
}): string {
  return slot.text && slot.text.trim() ? slot.text : (MOCK_TEXT_BY_KIND[slot.kind] ?? "Member Name");
}

/** Konva `fontStyle` string from a font spec's weight + italic flag.
 * Mirrors ElementShape's existing element-level logic so slots and plain
 * text elements behave identically once wired to the same renderer prop. */
export function resolveSlotFontStyle(font: { weight: number; italic?: boolean }): string {
  const bold = font.weight >= 600;
  if (font.italic && bold) return "italic bold";
  if (font.italic) return "italic";
  if (bold) return "bold";
  return "normal";
}

const DEFAULT_VERTICAL_ALIGN: Record<"title" | "subtitle" | "body" | "names", "top" | "middle" | "bottom"> = {
  title: "middle",
  subtitle: "middle",
  body: "top",
  names: "middle",
};

/** Resolves a slot's effective vertical alignment: the admin's own choice
 * when set, otherwise a sensible per-kind default (matching the hardcoded
 * defaults SlotMockText used before this field existed). */
export function resolveSlotVerticalAlign(
  slot: { verticalAlign?: "top" | "middle" | "bottom" },
  kind: "title" | "subtitle" | "body" | "names",
): "top" | "middle" | "bottom" {
  return slot.verticalAlign ?? DEFAULT_VERTICAL_ALIGN[kind];
}
