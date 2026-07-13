const MOCK_TEXT_BY_KIND: Record<"title" | "subtitle" | "body", string> = {
  title: "Slide Title",
  subtitle: "Subtitle copy goes here",
  body:
    "Body text — fills with slide content at generation time. Admins set " +
    "default font, color, and alignment here.",
};

/** Resolves what SlotMockText should display: the admin's own preview-text
 * override when set, otherwise the generic per-kind mock string. This is
 * a preview-only string — it never reaches the real PPTX export, which
 * fills slots with actual per-meeting data at generation time. */
export function resolveSlotPreviewText(slot: {
  kind: "title" | "subtitle" | "body";
  text?: string;
}): string {
  return slot.text ? slot.text : MOCK_TEXT_BY_KIND[slot.kind];
}
