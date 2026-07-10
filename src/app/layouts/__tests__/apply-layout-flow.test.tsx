/**
 * Chapter branding (MR-C) — "Apply to all slides" confirm flow + Active
 * badge, exercised directly against EditorLeftRail (the real per-layout
 * list component — /layouts has no separate "gallery/card" component,
 * layouts are shown as rows here). Covers:
 *   1. Confirm dialog shows the plan's exact copy, interpolating the
 *      layout name.
 *   2. Confirming calls actions.onApplyToAllSlides with the right id/name;
 *      Cancel calls nothing.
 *   3. The "Active" badge renders only on the item matching
 *      chapter.activeMasterLayoutId (isActive), never elsewhere.
 *   4. The apply action is hidden entirely when there's no chapter to
 *      publish to (canApplyToAllSlides=false).
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { EditorLeftRail, type LibraryActions } from "../components/EditorLeftRail";
import type { LibraryItem } from "../LayoutsEditor";

function makeItem(overrides: Partial<LibraryItem>): LibraryItem {
  return {
    id: "layout-1",
    chapterId: "chapter-1",
    name: "Deep Navy",
    description: null,
    thumbnailUrl: null,
    schemaVersion: 1,
    isArchived: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    templateKey: null,
    isActive: false,
    ...overrides,
  };
}

function makeActions(overrides: Partial<LibraryActions> = {}): LibraryActions {
  return {
    onCreate: vi.fn(),
    onRename: vi.fn(),
    onCopy: vi.fn(),
    onApplyToAllSlides: vi.fn().mockResolvedValue(undefined),
    onArchive: vi.fn(),
    onResetToFactory: vi.fn(),
    onClearLibrary: vi.fn(),
    ...overrides,
  };
}

describe("EditorLeftRail — apply-to-all-slides flow", () => {
  it("shows the confirm dialog with the exact spec copy, then calls onApplyToAllSlides on confirm", async () => {
    const actions = makeActions();
    const items = [makeItem({ id: "layout-1", name: "Deep Navy" })];

    render(
      <EditorLeftRail
        items={items}
        activeId="layout-1"
        onSelect={vi.fn()}
        canApplyToAllSlides
        actions={actions}
      />,
    );

    // RowActions only render on hover.
    fireEvent.mouseEnter(screen.getByTitle(/Deep Navy — double-click to rename/i));

    fireEvent.click(screen.getByTitle("Apply to all slides"));

    expect(
      screen.getByText('Use "Deep Navy" for all your slides?'),
    ).toBeInTheDocument();
    // Body copy per the locked plan text — asserted by substring (not exact
    // string equality) so curly-quote entity rendering doesn't make this
    // test brittle; the interpolated name and the key phrases are what
    // matter for confirming Hard Rule #8's warning reached the user.
    const dialogBody = screen.getByRole("dialog").textContent ?? "";
    expect(dialogBody).toContain("Deep Navy");
    expect(dialogBody).toContain("your chapter");
    expect(dialogBody).toContain("active theme");
    expect(dialogBody).toContain(
      "every slide, including ones you haven",
    );
    expect(dialogBody).toContain("created yet, will use it unless you");
    expect(dialogBody).toContain(
      "customized that slide individually. Continue?",
    );

    // The dialog's own confirm button (distinct from the row's trigger).
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /^Apply to all slides$/ }));

    await waitFor(() => {
      expect(actions.onApplyToAllSlides).toHaveBeenCalledWith("layout-1", "Deep Navy");
    });
  });

  it("does not call onApplyToAllSlides when Cancel is clicked", () => {
    const actions = makeActions();
    const items = [makeItem({ id: "layout-1", name: "Deep Navy" })];

    render(
      <EditorLeftRail
        items={items}
        activeId="layout-1"
        onSelect={vi.fn()}
        canApplyToAllSlides
        actions={actions}
      />,
    );

    fireEvent.mouseEnter(screen.getByTitle(/Deep Navy — double-click to rename/i));
    fireEvent.click(screen.getByTitle("Apply to all slides"));

    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(actions.onApplyToAllSlides).not.toHaveBeenCalled();
  });

  it("renders the Active badge only on the layout matching the chapter's active layout", () => {
    const items = [
      makeItem({ id: "layout-1", name: "Deep Navy", isActive: true }),
      makeItem({ id: "layout-2", name: "Warm Cream", isActive: false }),
    ];

    render(
      <EditorLeftRail
        items={items}
        activeId="layout-1"
        onSelect={vi.fn()}
        canApplyToAllSlides
        actions={makeActions()}
      />,
    );

    expect(screen.getAllByText("Active")).toHaveLength(1);
  });

  it("hides the apply action when there is no chapter to publish to", () => {
    const items = [makeItem({ id: "layout-1", name: "Deep Navy" })];

    render(
      <EditorLeftRail
        items={items}
        activeId="layout-1"
        onSelect={vi.fn()}
        canApplyToAllSlides={false}
        actions={makeActions()}
      />,
    );

    fireEvent.mouseEnter(screen.getByTitle(/Deep Navy — double-click to rename/i));
    expect(screen.queryByTitle("Apply to all slides")).not.toBeInTheDocument();
  });
});
