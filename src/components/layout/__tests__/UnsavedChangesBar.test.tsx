import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { UnsavedChangesBar } from "../UnsavedChangesBar";

function setup(overrides: Partial<React.ComponentProps<typeof UnsavedChangesBar>> = {}) {
  const onSave = vi.fn(() => Promise.resolve());
  const defaults: React.ComponentProps<typeof UnsavedChangesBar> = {
    hasChanges: true,
    isSaving: false,
    canSave: true,
    onSave,
  };
  const utils = render(<UnsavedChangesBar {...defaults} {...overrides} />);
  return { onSave, ...utils };
}

describe("UnsavedChangesBar — visibility", () => {
  test("renders nothing in the clean steady state", () => {
    const { container } = render(
      <UnsavedChangesBar
        hasChanges={false}
        isSaving={false}
        canSave={true}
        onSave={vi.fn()}
      />,
    );
    // No bar in the DOM at all — important so a clean page has zero layout
    // shift and no empty wrapper div.
    expect(screen.queryByTestId("unsaved-changes-bar")).toBeNull();
    expect(container.firstChild).toBeNull();
  });

  test("renders the bar when there are unsaved changes", () => {
    setup();
    expect(screen.getByTestId("unsaved-changes-bar")).toBeInTheDocument();
    expect(screen.getByText(/unsaved changes/i)).toBeInTheDocument();
  });
});

describe("UnsavedChangesBar — label", () => {
  test("shows generic 'Unsaved changes' when changeCount is omitted", () => {
    setup();
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
  });

  test("shows singular '1 unsaved change' for changeCount=1", () => {
    setup({ changeCount: 1 });
    expect(screen.getByText("1 unsaved change")).toBeInTheDocument();
  });

  test("shows plural 'N unsaved changes' for changeCount>1", () => {
    setup({ changeCount: 3 });
    expect(screen.getByText("3 unsaved changes")).toBeInTheDocument();
  });

  test("falls back to 'Unsaved changes' when changeCount=0 (still dirty from other signal)", () => {
    setup({ changeCount: 0 });
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
  });
});

describe("UnsavedChangesBar — Save button", () => {
  test("calls onSave when clicked", async () => {
    const { onSave } = setup();
    await userEvent.click(screen.getByRole("button", { name: /save changes/i }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  test("is disabled and skips onSave when canSave=false", async () => {
    const { onSave } = setup({ canSave: false, disabledReason: "blocked" });
    const btn = screen.getByRole("button", { name: /save changes/i });
    expect(btn).toBeDisabled();
    // userEvent respects disabled state — but to be explicit we use the
    // native fireEvent which is also a no-op against a disabled button.
    fireEvent.click(btn);
    expect(onSave).not.toHaveBeenCalled();
  });

  test("shows disabledReason as tooltip when canSave=false", () => {
    setup({ canSave: false, disabledReason: "Resolve duplicates first" });
    expect(screen.getByRole("button", { name: /save changes/i })).toHaveAttribute(
      "title",
      "Resolve duplicates first",
    );
  });

  test("shows Ctrl/Cmd+S tooltip when enabled", () => {
    setup();
    expect(screen.getByRole("button", { name: /save changes/i })).toHaveAttribute(
      "title",
      expect.stringMatching(/Ctrl\/Cmd\+S/i),
    );
  });

  test("is disabled while saving and shows a spinner", () => {
    setup({ isSaving: true });
    const btn = screen.getByRole("button", { name: /save changes/i });
    expect(btn).toBeDisabled();
    // lucide-react renders svg; verify an svg with spin class is present.
    expect(btn.querySelector("svg.animate-spin")).not.toBeNull();
  });
});

describe("UnsavedChangesBar — keyboard shortcut", () => {
  test("Ctrl+S triggers onSave when canSave=true", () => {
    const { onSave } = setup();
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  test("Meta+S (Mac) triggers onSave when canSave=true", () => {
    const { onSave } = setup();
    fireEvent.keyDown(window, { key: "s", metaKey: true });
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  test("Ctrl+S does NOT call onSave when canSave=false", () => {
    const { onSave } = setup({ canSave: false, disabledReason: "blocked" });
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    expect(onSave).not.toHaveBeenCalled();
  });

  test("Ctrl+S does NOT call onSave when isSaving=true (prevents double-submit)", () => {
    const { onSave } = setup({ isSaving: true });
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    expect(onSave).not.toHaveBeenCalled();
  });

  test("Ctrl+Shift+S does NOT fire (requires plain Ctrl/Cmd+S)", () => {
    const { onSave } = setup();
    fireEvent.keyDown(window, { key: "s", ctrlKey: true, shiftKey: true });
    expect(onSave).not.toHaveBeenCalled();
  });

  test("shortcut listener is removed when hasChanges becomes false", () => {
    const onSave = vi.fn();
    const { rerender } = render(
      <UnsavedChangesBar hasChanges={true} isSaving={false} canSave={true} onSave={onSave} />,
    );
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    expect(onSave).toHaveBeenCalledTimes(1);

    rerender(
      <UnsavedChangesBar hasChanges={false} isSaving={false} canSave={true} onSave={onSave} />,
    );
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    // Still 1 — listener was removed when hasChanges went false.
    expect(onSave).toHaveBeenCalledTimes(1);
  });
});

describe("UnsavedChangesBar — beforeunload guard", () => {
  let addSpy: ReturnType<typeof vi.spyOn>;
  let removeSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    addSpy = vi.spyOn(window, "addEventListener");
    removeSpy = vi.spyOn(window, "removeEventListener");
  });

  afterEach(() => {
    addSpy.mockRestore();
    removeSpy.mockRestore();
  });

  test("registers a beforeunload listener when hasChanges=true", () => {
    render(
      <UnsavedChangesBar hasChanges={true} isSaving={false} canSave={true} onSave={vi.fn()} />,
    );
    const registered = addSpy.mock.calls.some((call: unknown[]) => call[0] === "beforeunload");
    expect(registered).toBe(true);
  });

  test("does NOT register a beforeunload listener when hasChanges=false", () => {
    render(
      <UnsavedChangesBar hasChanges={false} isSaving={false} canSave={true} onSave={vi.fn()} />,
    );
    const registered = addSpy.mock.calls.some((call: unknown[]) => call[0] === "beforeunload");
    expect(registered).toBe(false);
  });

  test("removes the beforeunload listener when hasChanges flips back to false", () => {
    const { rerender } = render(
      <UnsavedChangesBar hasChanges={true} isSaving={false} canSave={true} onSave={vi.fn()} />,
    );
    rerender(
      <UnsavedChangesBar hasChanges={false} isSaving={false} canSave={true} onSave={vi.fn()} />,
    );
    const removed = removeSpy.mock.calls.some((call: unknown[]) => call[0] === "beforeunload");
    expect(removed).toBe(true);
  });
});

describe("UnsavedChangesBar — Save button pulse", () => {
  test("applies animate-pulse when hasChanges flips false -> true, clears after ~600ms", async () => {
    vi.useFakeTimers();
    const onSave = vi.fn();

    // Start clean — no bar at all.
    const { rerender } = render(
      <UnsavedChangesBar hasChanges={false} isSaving={false} canSave={true} onSave={onSave} />,
    );
    expect(screen.queryByTestId("unsaved-changes-bar")).toBeNull();

    // User makes an edit: flip to dirty. The pulse should be active on the
    // Save button for PULSE_MS (~600ms), then clear.
    rerender(
      <UnsavedChangesBar hasChanges={true} isSaving={false} canSave={true} onSave={onSave} />,
    );

    const btn = screen.getByRole("button", { name: /save changes/i });
    expect(btn.className).toMatch(/animate-pulse/);

    // Advance just past PULSE_MS and verify the pulse class is gone.
    await act(async () => {
      vi.advanceTimersByTime(650);
    });
    const btnAfter = screen.getByRole("button", { name: /save changes/i });
    expect(btnAfter.className).not.toMatch(/animate-pulse/);

    vi.useRealTimers();
  });

  test("does NOT apply continuous animate-pulse to the amber indicator dot", () => {
    const { container } = setup();
    // The inline amber dot is the first <span> with aria-hidden inside the
    // label group. It must not carry a continuous motion-safe:animate-pulse
    // class anymore (the pulse moved to the Save button as a one-time effect).
    const dot = container.querySelector('span[aria-hidden="true"].rounded-full');
    expect(dot).not.toBeNull();
    expect(dot?.className ?? "").not.toMatch(/animate-pulse/);
  });
});

describe("UnsavedChangesBar — keydown listener stability", () => {
  test("keydown still calls the latest onSave after the prop identity changes", () => {
    // Simulates the parent passing a fresh `handleSave` on every render.
    // The internal ref stash means the listener stays attached *and* picks
    // up the newest function body, so Ctrl/Cmd+S is never pointed at a
    // stale closure.
    const firstOnSave = vi.fn();
    const secondOnSave = vi.fn();
    const { rerender } = render(
      <UnsavedChangesBar
        hasChanges={true}
        isSaving={false}
        canSave={true}
        onSave={firstOnSave}
      />,
    );

    rerender(
      <UnsavedChangesBar
        hasChanges={true}
        isSaving={false}
        canSave={true}
        onSave={secondOnSave}
      />,
    );

    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    expect(firstOnSave).not.toHaveBeenCalled();
    expect(secondOnSave).toHaveBeenCalledTimes(1);
  });
});

describe("UnsavedChangesBar — accessibility", () => {
  test("wrapper does NOT combine role=region with aria-live", () => {
    const { container } = setup();
    const bar = container.querySelector('[data-testid="unsaved-changes-bar"]');
    expect(bar).not.toBeNull();
    // The wrapper must NOT expose role=region or aria-live — that combo
    // advertises a landmark AND re-announces every descendant update.
    expect(bar?.getAttribute("role")).toBeNull();
    expect(bar?.getAttribute("aria-live")).toBeNull();
  });

  test("label span carries role=status for polite announcements", () => {
    setup();
    // The label text has an implicit aria-live via role=status.
    const statusEl = screen.getByRole("status");
    expect(statusEl.textContent).toMatch(/unsaved changes/i);
  });
});

describe("UnsavedChangesBar — save success flash", () => {
  test("shows 'Saved' briefly after a successful save, then hides", async () => {
    vi.useFakeTimers();
    const onSave = vi.fn();
    const { rerender } = render(
      <UnsavedChangesBar hasChanges={true} isSaving={false} canSave={true} onSave={onSave} />,
    );

    // Simulate save-in-progress: isSaving flips to true while still hasChanges.
    rerender(
      <UnsavedChangesBar hasChanges={true} isSaving={true} canSave={true} onSave={onSave} />,
    );
    // Save completes: hasChanges clears, isSaving returns to false.
    rerender(
      <UnsavedChangesBar hasChanges={false} isSaving={false} canSave={true} onSave={onSave} />,
    );

    expect(screen.getByText("Saved")).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(1100);
    });

    expect(screen.queryByText("Saved")).toBeNull();
    vi.useRealTimers();
  });

  test("does NOT show 'Saved' flash if the save failed (hasChanges stays true)", async () => {
    vi.useFakeTimers();
    const onSave = vi.fn();
    const { rerender } = render(
      <UnsavedChangesBar hasChanges={true} isSaving={false} canSave={true} onSave={onSave} />,
    );
    rerender(
      <UnsavedChangesBar hasChanges={true} isSaving={true} canSave={true} onSave={onSave} />,
    );
    // Save failed: isSaving=false but hasChanges still true.
    rerender(
      <UnsavedChangesBar hasChanges={true} isSaving={false} canSave={true} onSave={onSave} />,
    );
    expect(screen.queryByText("Saved")).toBeNull();
    vi.useRealTimers();
  });
});
