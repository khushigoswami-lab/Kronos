import { useState } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SlideDefinition } from "@/hooks/useSlideDefinitions";

const { persist } = vi.hoisted(() => ({ persist: vi.fn() }));
vi.mock("@/hooks/useSlideDefinitions", () => ({
  useUpdateSlide: () => {
    const [isPending, setPending] = useState(false);
    return {
      isPending,
      mutateAsync: async (payload: unknown) => {
        setPending(true);
        try { return await persist(payload); }
        finally { setPending(false); }
      },
    };
  },
}));
vi.mock("@/hooks/useSlideSchemas", () => ({
  useSchemaForSlide: () => ({
    schema: { fields: [
      { key: "stats", label: "Stats", type: "stat_list" },
      { key: "layout", type: "hidden", default: "stats" },
    ] },
    isLoading: false,
    error: null,
  }),
}));

import { SlideContentPanel } from "../SlideContentPanel";

function slide(id = "global", value = "11,707"): SlideDefinition {
  return {
    id, chapterId: "chapter", slideKey: `slide_28_${id}_stats`, label: `${id} stats`,
    slideType: "DATA_DRIVEN", section: "Stats", templateKey: "stats",
    displayOrder: 28, isEnabled: true, isCustom: false, masterLayoutId: null,
    config: { stats: [{ value, label: "Chapters", _rowId: "stat-1" }] },
  };
}
function deferred() {
  let resolve!: (value: unknown) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function mount() {
  const closed = vi.fn();
  const saved = vi.fn();
  function Editor() {
    const [open, setOpen] = useState(true);
    return <SlideContentPanel slide={slide()} chapterId="chapter" open={open}
      onOpenChange={(next) => { closed(next); setOpen(next); }} onSaved={saved} />;
  }
  return { ...render(<Editor />), closed, saved };
}
async function change(value = "11,708") {
  await waitFor(() => expect(screen.getByLabelText("Stat 1 value")).toBeEnabled());
  fireEvent.change(screen.getByLabelText("Stat 1 value"), { target: { value } });
}
async function closeVia(path: string) {
  if (path === "Escape") await userEvent.keyboard("{Escape}");
  else if (path === "backdrop") {
    const overlay = document.querySelector<HTMLElement>('[data-slot="sheet-overlay"]')!;
    await userEvent.click(overlay);
  } else fireEvent.click(screen.getByRole("button", { name: path }));
}

beforeEach(() => {
  vi.stubGlobal("PointerEvent", MouseEvent);
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({data:{config:slide().config,statsConfigVersion:0,centralStats:{available:true,revision:0}}}))));
  persist.mockReset().mockImplementation(async (payload: {expectedRevision?:number}) => ({data:{statsConfigVersion:(payload.expectedRevision ?? 0)+1}}));
  vi.spyOn(Date.prototype, "toLocaleTimeString").mockReturnValue("14:32");
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("N04 actual Sheet close paths", () => {
  it.each(["Close", "Cancel", "backdrop", "Escape"])("dirty %s asks; Cancel retains draft; Discard closes", async (path) => {
    const { closed } = mount();
    await change();
    await closeVia(path);
    const dialog = await screen.findByRole("dialog", { name: "Discard your changes?" });
    expect(closed).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Discard your changes?" })).not.toBeInTheDocument());
    expect(screen.getByLabelText("Stat 1 value")).toHaveValue("11,708");
    expect(screen.getByRole("dialog", { name: "global stats" })).toBeVisible();
    await closeVia(path);
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Discard your changes?" })).getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "global stats" })).not.toBeInTheDocument());
    expect(closed).toHaveBeenCalledWith(false);
  });

  it.each(["Close", "Cancel", "backdrop", "Escape"])("clean %s closes without a prompt", async (path) => {
    const { closed } = mount();
    await closeVia(path);
    await waitFor(() => expect(closed).toHaveBeenCalledWith(false));
    expect(screen.queryByText("Discard your changes?")).not.toBeInTheDocument();
  });

  it("Escape dismisses only the discard dialog and keeps the editor draft", async () => {
    const { closed } = mount();
    await change();
    await closeVia("Escape");
    await screen.findByRole("dialog", { name: "Discard your changes?" });
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByText("Discard your changes?")).not.toBeInTheDocument());
    expect(screen.getByLabelText("Stat 1 value")).toHaveValue("11,708");
    expect(closed).not.toHaveBeenCalled();
  });
});

describe("N04 saves", () => {
  it("stays open after save, shows persistent local time, then clears it on editing", async () => {
    const { closed, saved } = mount();
    await change();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved 14:32")).toBeVisible();
    expect(screen.getByRole("dialog", { name: "global stats" })).toBeVisible();
    expect(screen.queryByText("Unsaved")).not.toBeInTheDocument();
    expect(saved).toHaveBeenCalledWith({ id: "global", config: {
      stats: [{ value: "11,708", label: "Chapters" }], hasOverride: true,
    } });
    expect(closed).not.toHaveBeenCalled();
    fireEvent.focus(screen.getByLabelText("Stat 1 value"));
    expect(screen.getByText("Saved 14:32")).toBeVisible();
    await change("11,709");
    expect(screen.queryByText("Saved 14:32")).not.toBeInTheDocument();
    expect(screen.getByText("Unsaved")).toBeVisible();
  });

  it("successful save retains edits made during the request and leaves them unsaved", async () => {
    const pending = deferred();
    persist.mockReturnValueOnce(pending.promise);
    const { closed, saved } = mount();
    await change();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByLabelText("Stat 1 value")).toBeEnabled();
    expect(screen.getByRole("button", { name: /Saving/ })).toBeDisabled();
    await change("11,709");
    await act(async () => pending.resolve({data:{statsConfigVersion:1}}));
    expect(screen.getByLabelText("Stat 1 value")).toHaveValue("11,709");
    expect(screen.getByText("Unsaved")).toBeVisible();
    expect(screen.queryByText(/^Saved /)).not.toBeInTheDocument();
    expect(closed).not.toHaveBeenCalled();
    expect(saved).toHaveBeenCalledWith(expect.objectContaining({ config: expect.objectContaining({
      stats: [expect.objectContaining({ value: "11,708" })],
    }) }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved 14:32")).toBeVisible();
    expect(persist).toHaveBeenLastCalledWith(expect.objectContaining({ config: expect.objectContaining({
      stats: [expect.objectContaining({ value: "11,709" })],
    }) }));
  });

  it("validation failure preserves the draft and shows the error for retry", async () => {
    persist.mockRejectedValueOnce(Object.assign(new Error("Unable to save stats"),{status:422}));
    const { closed } = mount();
    await change();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Unable to save stats")).toBeVisible();
    expect(screen.getByLabelText("Stat 1 value")).toHaveValue("11,708");
    expect(screen.getByText("Unsaved")).toBeVisible();
    expect(closed).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved 14:32")).toBeVisible();
    expect(screen.queryByText("Unable to save stats")).not.toBeInTheDocument();
  });

  it("same-slide refetch preserves the draft and saved feedback", async () => {
    const props = { slide: slide(), chapterId: "chapter", open: true, onOpenChange: vi.fn() };
    const view = render(<SlideContentPanel {...props} />);
    await change();
    view.rerender(<SlideContentPanel {...props} slide={slide("global", "server value")} />);
    expect(screen.getByLabelText("Stat 1 value")).toHaveValue("11,708");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Saved 14:32");
    view.rerender(<SlideContentPanel {...props} slide={slide("global", "new server value")} />);
    expect(screen.getByText("Saved 14:32")).toBeVisible();
    expect(screen.getByLabelText("Stat 1 value")).toHaveValue("11,708");
  });

  it.each(["switch", "reopen", "chapter"])("ignores stale save success after %s", async (transition) => {
    const pending = deferred();
    persist.mockReturnValueOnce(pending.promise);
    const props = { slide: slide(), chapterId: "chapter", open: true, onOpenChange: vi.fn(), onSaved: vi.fn() };
    const view = render(<SlideContentPanel {...props} />);
    await change();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    if (transition === "reopen") view.rerender(<SlideContentPanel {...props} open={false} />);
    view.rerender(<SlideContentPanel {...props}
      slide={transition === "switch" ? slide("india", "53,882cr") : slide()}
      chapterId={transition === "chapter" ? "another-chapter" : "chapter"} />);
    await change("new session draft");
    await act(async () => pending.resolve({data:{statsConfigVersion:1}}));
    expect(screen.getByLabelText("Stat 1 value")).toHaveValue("new session draft");
    expect(screen.getByText("Unsaved")).toBeVisible();
    expect(screen.queryByText(/^Saved /)).not.toBeInTheDocument();
    expect(props.onOpenChange).not.toHaveBeenCalled();
    expect(props.onSaved).not.toHaveBeenCalled();
  });

  it("ignores a stale error after reopening the same slide", async () => {
    const pending = deferred();
    persist.mockReturnValueOnce(pending.promise);
    const props = { slide: slide(), chapterId: "chapter", open: true, onOpenChange: vi.fn() };
    const view = render(<SlideContentPanel {...props} />);
    await change();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    view.rerender(<SlideContentPanel {...props} open={false} />);
    view.rerender(<SlideContentPanel {...props} />);
    await act(async () => pending.reject(new Error("Old request failed")));
    expect(screen.queryByText("Old request failed")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Stat 1 value")).toHaveValue("11,707");
  });

  it("direct copy content stays readonly", () => {
    render(<SlideContentPanel slide={{ ...slide(), copyOfSlideId: "original" }} chapterId="chapter" open onOpenChange={vi.fn()} />);
    expect(screen.getByLabelText("Stat 1 value")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });
});
