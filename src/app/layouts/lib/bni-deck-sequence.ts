import type { TemplateKey } from "@/lib/ppt/template-slots";

// ============================================================================
// BNI_FULL_DECK_SEQUENCE — the canonical BNI weekly meeting slide order.
//
// This is the ONLY place that defines what slides the "Build Full BNI Deck"
// button creates and in what order. Edit here to change the default deck.
//
// Rules:
//   - `templateKey` must be a valid TemplateKey from template-slots.ts
//   - `name` is the default display name created in the library
//   - Order matches the standard BNI meeting agenda
// ============================================================================

export type BniDeckSlide = {
  templateKey: TemplateKey;
  name: string;
};

export const BNI_FULL_DECK_SEQUENCE: ReadonlyArray<BniDeckSlide> = [
  // ── 1. Opening ────────────────────────────────────────────────────────────
  { templateKey: "welcome", name: "Welcome" },

  // ── 2. National Anthem ────────────────────────────────────────────────────
  { templateKey: "video", name: "National Anthem" },

  // ── 3. Success Story ──────────────────────────────────────────────────────
  { templateKey: "single_person", name: "Success Story" },

  // ── 4. Announcements ──────────────────────────────────────────────────────
  { templateKey: "presenter_card", name: "Announcements" },

  // ── 5. Silver Sponsors ────────────────────────────────────────────────────
  { templateKey: "multi_person", name: "Silver Sponsors" },

  // ── 6. Chapter Champion ───────────────────────────────────────────────────
  { templateKey: "champion", name: "Chapter Champion" },

  // ── 7. Title Sponsor ──────────────────────────────────────────────────────
  { templateKey: "sponsor", name: "Title Sponsor" },

  // ── 8. Welcome Visitors ───────────────────────────────────────────────────
  { templateKey: "visitor_welcome", name: "Welcome Visitors" },

  // ── 9. Mentors / MT ───────────────────────────────────────────────────────
  { templateKey: "mentor_card", name: "Mentors" },

  // ── 10. Weekly Presentation ───────────────────────────────────────────────
  { templateKey: "weekly_presentation", name: "Weekly Presentation" },

  // ── 11. Referrals & Testimonials ──────────────────────────────────────────
  { templateKey: "referrals_testimonials", name: "Referrals & Testimonials" },

  // ── 12. Feature Presentation ──────────────────────────────────────────────
  { templateKey: "speaker_rotation", name: "Feature Presentation" },

  // ── 13. Core Values / Education ───────────────────────────────────────────
  { templateKey: "core_values", name: "Core Values" },

  // ── 14. Annual Investment ─────────────────────────────────────────────────
  { templateKey: "investment_card", name: "Annual Investment" },

  // ── 15. Chapter Stats ─────────────────────────────────────────────────────
  { templateKey: "stats", name: "Chapter Stats" },
] as const;
