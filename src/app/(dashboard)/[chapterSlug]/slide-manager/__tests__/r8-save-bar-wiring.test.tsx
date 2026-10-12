/**
 * R8 / M28 — sticky-save-bar adoption regression test.
 *
 * Drives a focused integration assertion via a lightweight harness. The full
 * page module imports a heavy stack (ChapterContext provider, react-query,
 * sonner, multiple custom hooks). Mocking all of that just to drive a real
 * drag-end was deemed too brittle per the Stage-2 plan; the drag-end logic is
 * exhaustively covered as a pure function in
 * src/lib/slide-manager/__tests__/compute-drag-end-update.test.ts.
 *
 * What we assert here is the smaller-scope contract that page.tsx now uses
 * the shared <UnsavedChangesBar /> instead of the old inline Save / Discard /
 * "Unsaved changes" badge cluster. That's a plain text/DOM assertion that
 * doesn't need the full hook surface.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const PAGE_PATH = resolve(__dirname, "..", "page.tsx");
const PAGE_SRC = readFileSync(PAGE_PATH, "utf8");

describe("R8 M28 — slide-manager page adopts UnsavedChangesBar", () => {
  it("imports the shared sticky-save-bar component", () => {
    expect(PAGE_SRC).toMatch(
      /import\s*\{\s*UnsavedChangesBar\s*\}\s*from\s*"@\/components\/layout\/UnsavedChangesBar"/,
    );
  });

  it("imports the count-slide-changes helper for the change-count prop", () => {
    expect(PAGE_SRC).toMatch(
      /import\s*\{\s*countSlideChanges\s*\}\s*from\s*"@\/lib\/slide-manager\/count-slide-changes"/,
    );
  });

  it("imports the section-block handler builders that wrap compute-drag-end-update", () => {
    // R9 / M29: page.tsx no longer imports computeDragEndUpdate directly;
    // it consumes the testable handler builders from
    // section-block-handlers.ts, which internally call computeDragEndUpdate.
    expect(PAGE_SRC).toMatch(
      /buildHandleSectionBlockDragEnd[\s\S]*?from\s*"@\/lib\/slide-manager\/section-block-handlers"/,
    );
    expect(PAGE_SRC).toMatch(
      /buildHandleMoveSlide[\s\S]*?from\s*"@\/lib\/slide-manager\/section-block-handlers"/,
    );
  });

  it("imports toast for save error feedback", () => {
    expect(PAGE_SRC).toMatch(/import\s*\{\s*toast\s*\}\s*from\s*"sonner"/);
  });

  it("mounts the <UnsavedChangesBar /> component", () => {
    expect(PAGE_SRC).toMatch(/<UnsavedChangesBar\b/);
  });

  it("does not render the old inline Save Changes button", () => {
    // The previous inline button rendered the literal string "Save Changes"
    // alongside the <Save> icon. The shared bar now owns that button.
    expect(PAGE_SRC).not.toMatch(/>\s*Save Changes\s*</);
  });

  it("does not import the Save lucide icon (dead after the refactor)", () => {
    // Defensive: the inline Save button used the Save icon; nothing else
    // in this module needs it.
    expect(PAGE_SRC).not.toMatch(/^\s*Save,\s*$/m);
  });

  it("toasts errors on save failure (not silently caught)", () => {
    expect(PAGE_SRC).toMatch(/toast\.error\(/);
  });

  it("awaits the final reorder/refetch before clearing the saved local order", () => {
    const body = PAGE_SRC.match(/handleSave\s*=\s*useCallback\(\s*async[\s\S]*?\}\s*,\s*\[/)![0];
    expect(body).toMatch(/await reorderSlides\.mutateAsync[\s\S]*setLocalSlides\(null\)/);
    expect(PAGE_SRC).not.toMatch(/if\s*\(!localSlides && serverSlides\)\s*\{\s*setLocalSlides/);
  });

  it("runs per-slide updateSlide before reorderSlides in handleSave", () => {
    // Capture the body of handleSave and assert ordering by source position.
    const bodyMatch = PAGE_SRC.match(/handleSave\s*=\s*useCallback\(\s*async[\s\S]*?\}\s*,\s*\[/);
    expect(bodyMatch).not.toBeNull();
    const body = bodyMatch![0];
    const promiseAllIdx = body.indexOf("Promise.all(updates)");
    const reorderIdx = body.indexOf("reorderSlides.mutateAsync");
    expect(promiseAllIdx).toBeGreaterThan(-1);
    expect(reorderIdx).toBeGreaterThan(-1);
    expect(promiseAllIdx).toBeLessThan(reorderIdx);
  });

  it("renders an inline Discard button only when hasUnsavedChanges is true", () => {
    expect(PAGE_SRC).toMatch(
      /\{hasUnsavedChanges\s*&&\s*\(\s*<Button[^>]*onClick=\{handleDiscard\}/,
    );
  });
});

describe("Slide Manager EditHistoryBadge column — no overlap with Slide N", () => {
  it("gives EditHistoryBadge a wide truncated meta column (not w-20)", () => {
    // Regression: w-20 (80px) was far too narrow for "Jun 16, 2026 · Name"
    // and overflowed left into the Slide N label.
    expect(PAGE_SRC).not.toMatch(/EditHistoryBadge[\s\S]{0,200}shrink-0 w-20\b/);
    expect(PAGE_SRC).toMatch(/min-w-\[10rem\].*EditHistoryBadge|EditHistoryBadge[\s\S]{0,120}min-w-0 max-w-full/);
    expect(PAGE_SRC).toMatch(/w-\[11rem\].*min-w-\[10rem\]|min-w-\[10rem\].*max-w-\[12\.5rem\]/);
  });
});
