import type { MasterLayoutDocument } from "./master-layout";
import { SLIDE_W_INCHES, SLIDE_H_INCHES } from "./master-layout";
import type { TemplateKey } from "./template-slots";

// ============================================================================
// layout-defaults — Factory producing TRULY BLANK MasterLayoutDocuments.
//
// The user opted into a fresh-PPT model: every new slide layout starts as
// a 13.333" × 7.5" white canvas with no chrome, no slots, no decorations.
// Admin builds everything from scratch — uploads images via the asset
// library, drags them on, drops named slots from the right rail's
// Add-a-field shortcuts, saves.
//
// Earlier iterations (MR !103, !110, !115) tried to seed layouts with
// per-template Python-faithful positions, then with chrome-only
// starters. Both fought us (Python edge cases, stale bootstrapped
// rows). This one is the simplest model that admins recognize: "fresh
// slide, build it yourself, like a blank PowerPoint deck."
// ============================================================================

/**
 * Returns a fully blank MasterLayoutDocument: white background, zero
 * chrome elements, zero slots. `templateKey` is now optional — admins
 * create layouts as free-form designs and bind them to per-meeting
 * slide types later in slide-manager. When supplied, the editor's
 * Add-a-field shortcuts can pre-populate canonical names from that
 * template; when omitted, a generic curated list is shown.
 */
export function defaultLayoutDocument(templateKey?: TemplateKey): MasterLayoutDocument {
  return {
    version: 1,
    ...(templateKey ? { templateKey } : {}),
    size: { w: SLIDE_W_INCHES, h: SLIDE_H_INCHES, unit: "in" },
    background: { type: "color", value: "#FFFFFF" },
    elements: [],
    slots: [],
  };
}

/** Default human-friendly name for a per-template default layout. */
export function defaultLayoutName(templateKey: TemplateKey): string {
  // Kept stable so the bootstrap path + parse-templateKey-from-name keep
  // working consistently. Bootstrap is no longer auto-fired by the editor;
  // admin clicks + New to create their first layout from this blank doc.
  return `Default — ${templateKey}`;
}
