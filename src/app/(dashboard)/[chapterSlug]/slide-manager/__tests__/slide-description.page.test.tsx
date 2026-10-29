import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DragEndEvent } from "@dnd-kit/core";
import type { SlideDefinition } from "@/hooks/useSlideDefinitions";
import { layoutFixture } from "./layout-fixture";

const state = vi.hoisted(() => ({
  slides: [] as SlideDefinition[],
  chapterId: "chapter",
  dragEnd: undefined as ((event: DragEndEvent) => void) | undefined,
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
const queryClient = {
  invalidateQueries: vi.fn(),
  refetchQueries: vi.fn().mockResolvedValue(undefined),
  getQueryData: vi.fn(() => ({ data: state.slides })),
  setQueriesData: vi.fn(),
};
const mutation = { mutateAsync: vi.fn(), mutate: vi.fn(), isPending: false };
vi.mock("sonner", () => ({ toast }));
vi.mock("@dnd-kit/core", async (importOriginal) => {
  const real = await importOriginal<typeof import("@dnd-kit/core")>();
  return {
    ...real,
    DndContext: (props: React.ComponentProps<typeof real.DndContext>) => {
      state.dragEnd = props.onDragEnd;
      return <real.DndContext {...props} />;
    },
  };
});
vi.mock("@/hooks/useSlideDefinitions", () => ({
  useSlideDefinitions: () => ({ data: { data: state.slides, sections: ["Opening"] }, isLoading: false }),
  useUpdateSlide: () => mutation,
  useReorderSlides: () => mutation,
  useCreateSlide: () => mutation,
  useDeleteSlide: () => mutation,
  useCloneSlide: () => mutation,
  useRestoreSlides: () => mutation,
}));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: state.chapterId }) }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { role: "CHAPTER_ADMIN" } } }) }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({}), useQueryClient: () => queryClient }));
vi.mock("@/hooks/useSlideHealth", () => ({ useSlideHealth: () => ({ data: { rows: [] } }) }));
vi.mock("@/hooks/useSlideSections", () => ({ useSlideSections: () => ({ sections: ["Opening"] }) }));
vi.mock("../SlideContentPanel", () => ({ SlideContentPanel: () => null }));
vi.mock("../SlidePreviewPanel", () => ({ SlidePreviewPanel: () => null }));
vi.mock("../SequencesPanel", () => ({ SequencesPanel: () => null }));
vi.mock("@/components/ppt/GenerateDeckPanel", () => ({ GenerateDeckPanel: () => null }));
vi.mock("@/components/slide-manager/AddSlideDialog", () => ({ AddSlideDialog: () => null }));
import SlideManagerPage from "../page";

const base: SlideDefinition = {
  id: "custom",
  chapterId: "chapter",
  slideKey: "custom",
  label: "Committee",
  slideType: "STATIC",
  section: "Opening",
  templateKey: "image_slide",
  displayOrder: 1,
  isEnabled: true,
  isCustom: true,
  masterLayoutId: null,
  config: { image: "/uploads/a.png", title: "T" },
};
beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState({}, "", "/fixture/slide-manager");
  state.slides = [base];
  state.chapterId = "chapter";
  mutation.mutateAsync.mockReset().mockResolvedValue({ data: { ...base, config: { ...base.config, description: "VP" } } });
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(layoutFixture(state.slides, ["Opening"]))));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => vi.unstubAllGlobals());
async function renderPage() {
  const view = render(<SlideManagerPage />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Preview Committee" })).toBeEnabled());
  return view;
}
async function openAddNote() {
  fireEvent.click(screen.getByRole("button", { name: "Add note for Committee" }));
  return within(await screen.findByRole("dialog"));
}

describe("NOTE-PAGE Slide Manager note interactions", () => {
  it("NOTE-PAGE adding a note sends only the description", async () => {
    await renderPage();
    const pop = await openAddNote();
    fireEvent.change(pop.getByPlaceholderText("e.g. VP or ST"), { target: { value: "  VP  " } });
    fireEvent.click(pop.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mutation.mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutation.mutateAsync).toHaveBeenCalledWith({ slideId: "custom", description: "VP", deferInvalidation: true });
  });

  it("NOTE-PAGE deleting a note sends description null", async () => {
    state.slides = [{ ...base, config: { ...base.config, description: "Old" } }];
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit note for Committee" }));
    const pop = within(await screen.findByRole("dialog"));
    fireEvent.click(pop.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(mutation.mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutation.mutateAsync).toHaveBeenCalledWith({ slideId: "custom", description: null, deferInvalidation: true });
  });

  it("NOTE-PAGE success merges the committed config and updatedAt with null attribution", async () => {
    mutation.mutateAsync.mockResolvedValueOnce({
      data: {
        ...base,
        label: "Server label",
        updatedBy: "user-id-123",
        updatedAt: "server-stamp",
        config: { description: "VP", image: "/uploads/other-editor.png" },
      },
    });
    await renderPage();
    const pop = await openAddNote();
    fireEvent.change(pop.getByPlaceholderText("e.g. VP or ST"), { target: { value: "VP" } });
    fireEvent.click(pop.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Note updated"));
    expect(queryClient.setQueriesData).toHaveBeenCalledTimes(1);
    expect(queryClient.setQueriesData).toHaveBeenCalledWith(
      { queryKey: ["slide-definitions", "chapter"] },
      expect.any(Function),
    );
    const updater = queryClient.setQueriesData.mock.calls[0][1] as (c: unknown) => { data: SlideDefinition[]; sections: string[] };
    const other: SlideDefinition = { ...base, id: "other" };
    const cached = {
      data: [{ ...base, updatedBy: "Sasha Shah", updatedAt: "old-stamp" }, other],
      sections: ["Opening"],
    };
    const updated = updater(cached);
    expect(updated.data[0]).toEqual({
      ...cached.data[0],
      config: { description: "VP", image: "/uploads/other-editor.png" },
      updatedAt: "server-stamp",
      updatedBy: null,
    });
    expect(updated.data[1]).toBe(other);
    expect(updated.sections).toEqual(["Opening"]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    // Second case: mutateAsync resolves {}
    queryClient.setQueriesData.mockClear();
    toast.success.mockClear();
    mutation.mutateAsync.mockResolvedValueOnce({});
    const pop2 = await openAddNote();
    fireEvent.change(pop2.getByPlaceholderText("e.g. VP or ST"), { target: { value: "VP2" } });
    fireEvent.click(pop2.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Note updated"));
    expect(queryClient.setQueriesData).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it.each(["click", "enter"] as const)("NOTE-PAGE a failed save keeps the popover open with the typed draft (%s)", async (trigger) => {
    mutation.mutateAsync.mockRejectedValueOnce(new Error("This slide follows 'Root'. Edit the original."));
    await renderPage();
    const pop = await openAddNote();
    const input = pop.getByPlaceholderText("e.g. VP or ST");
    fireEvent.change(input, { target: { value: "VP" } });
    if (trigger === "click") {
      fireEvent.click(pop.getByRole("button", { name: "Save" }));
    } else {
      fireEvent.keyDown(input, { key: "Enter" });
    }
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("This slide follows 'Root'. Edit the original."));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(pop.getByPlaceholderText("e.g. VP or ST")).toHaveValue("VP");
    expect(toast.success).not.toHaveBeenCalled();
    expect(pop.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it.each(["success", "failure"] as const)("NOTE-PAGE a note save never freezes the list into a local draft (%s)", async (outcome) => {
    if (outcome === "failure") {
      mutation.mutateAsync.mockRejectedValueOnce(new Error("x"));
    }
    const view = await renderPage();
    const pop = await openAddNote();
    fireEvent.change(pop.getByPlaceholderText("e.g. VP or ST"), { target: { value: "VP" } });
    fireEvent.click(pop.getByRole("button", { name: "Save" }));
    if (outcome === "success") {
      await waitFor(() => expect(toast.success).toHaveBeenCalled());
    } else {
      await waitFor(() => expect(toast.error).toHaveBeenCalled());
    }
    state.slides = [{ ...base, config: { description: "From server" } }];
    view.rerender(<SlideManagerPage />);
    expect(await screen.findByText("From server")).toBeInTheDocument();
  });

  it.each([
    ["A->B", "success"],
    ["A->B", "reject"],
    ["A->B->A", "success"],
    ["A->B->A", "reject"],
  ] as const)("NOTE-PAGE a superseded chapter visit does not touch the cache or the toasts (%s, %s)", async (path, outcome) => {
    let settleSuccess!: (val: unknown) => void;
    let settleReject!: (err: unknown) => void;
    mutation.mutateAsync.mockImplementationOnce(
      () => new Promise((res, rej) => { settleSuccess = res; settleReject = rej; }),
    );
    const view = await renderPage();
    const pop = await openAddNote();
    fireEvent.change(pop.getByPlaceholderText("e.g. VP or ST"), { target: { value: "VP" } });
    fireEvent.click(pop.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mutation.mutateAsync).toHaveBeenCalledTimes(1));

    state.chapterId = "other";
    view.rerender(<SlideManagerPage />);
    if (path === "A->B->A") {
      state.chapterId = "chapter";
      view.rerender(<SlideManagerPage />);
    }

    if (outcome === "success") {
      await act(async () => {
        settleSuccess({ data: { ...base, config: { description: "VP" } } });
      });
    } else {
      await act(async () => {
        settleReject(new Error("superseded failure"));
      });
    }
    expect(queryClient.setQueriesData).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it.each([[42], [{}], [["x"]], [null]] as const)("NOTE-PAGE non-string stored notes render safely (%j)", async (value) => {
    state.slides = [{ ...base, config: { description: value } as unknown as Record<string, unknown> }];
    await renderPage();
    expect(screen.getByRole("button", { name: "Add note for Committee" })).toBeInTheDocument();
  });

  it("NOTE-PAGE both note inputs are capped at 2000 characters", async () => {
    await renderPage();
    const addPop = await openAddNote();
    expect(addPop.getByPlaceholderText("e.g. VP or ST")).toHaveAttribute("maxlength", "2000");

    state.slides = [{ ...base, config: { ...base.config, description: "Existing" } }];
    const view = render(<SlideManagerPage />);
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Preview Committee" })[0]).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Edit note for Committee" }));
    const editPop = within(await screen.findByRole("dialog"));
    expect(editPop.getByPlaceholderText("e.g. VP or ST")).toHaveAttribute("maxlength", "2000");
    view.unmount();
  });

  it("NOTE-PAGE a background description refresh does not overwrite an open draft", async () => {
    state.slides = [{ ...base, config: { ...base.config, description: "Old" } }];
    const view = await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit note for Committee" }));
    const pop = within(await screen.findByRole("dialog"));
    const input = pop.getByPlaceholderText("e.g. VP or ST");
    fireEvent.change(input, { target: { value: "Mine" } });

    state.slides = [{ ...base, config: { ...base.config, description: "From server" } }];
    view.rerender(<SlideManagerPage />);
    expect(pop.getByPlaceholderText("e.g. VP or ST")).toHaveValue("Mine");

    mutation.mutateAsync.mockRejectedValueOnce(new Error("x"));
    fireEvent.click(pop.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("x"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(pop.getByPlaceholderText("e.g. VP or ST")).toHaveValue("Mine");
  });

  it.each(["success", "failure"] as const)("NOTE-PAGE note saves keep an existing layout draft (%s)", async (outcome) => {
    const s2: SlideDefinition = {
      ...base,
      id: "second",
      slideKey: "second",
      label: "Announcements",
      section: "Closing",
      displayOrder: 2,
      isEnabled: true,
    };
    state.slides = [base, s2];
    const baseFixture = layoutFixture(state.slides, ["Opening", "Closing"], "rev-initial");
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/layout") && init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        return Response.json({
          ...baseFixture,
          revision: "rev-after-toggle",
          definitions: baseFixture.definitions.map((d) => {
            const ch = body.changes.find((c: { id: string }) => c.id === d.id);
            return ch ? { ...d, ...ch } : d;
          }),
        });
      }
      return Response.json(baseFixture);
    });
    vi.stubGlobal("fetch", fetchMock);

    await renderPage();
    await waitFor(() => expect(within(document.getElementById("slide-custom")!).getByRole("switch")).toBeEnabled());

    // 1. Enable/disable toggle through the page's own control
    fireEvent.click(within(document.getElementById("slide-second")!).getByRole("switch"));
    await waitFor(() => expect(within(document.getElementById("slide-second")!).getByRole("switch")).not.toBeChecked());

    // 2. Order & section change through the page's DndContext dragEnd control (drag 'second' from Closing to 'custom' in Opening)
    act(() => {
      state.dragEnd!({ active: { id: "second" }, over: { id: "custom" } } as DragEndEvent);
    });
    expect(screen.getByRole("status", { name: "Unsaved changes" })).toBeVisible();

    // 3. Save a note on 'custom' over the layout draft
    if (outcome === "failure") {
      mutation.mutateAsync.mockRejectedValueOnce(new Error("x"));
    } else {
      mutation.mutateAsync.mockResolvedValueOnce({
        data: { ...base, config: { ...base.config, description: "VP" }, updatedAt: "stamp-1" },
      });
    }
    const pop = await openAddNote();
    fireEvent.change(pop.getByPlaceholderText("e.g. VP or ST"), { target: { value: "VP" } });
    fireEvent.click(pop.getByRole("button", { name: "Save" }));
    if (outcome === "success") {
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Note updated"));
      expect(await screen.findByText("VP")).toBeInTheDocument();
    } else {
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("x"));
      expect(pop.getByPlaceholderText("e.g. VP or ST")).toHaveValue("VP");
    }

    // Verify layout draft values (order, section, enabled flags) and dirty state survive
    expect(screen.getByRole("status", { name: "Unsaved changes" })).toBeVisible();
    const order = screen.getAllByRole("button", { name: /^Preview / }).map((b) => b.getAttribute("aria-label")!.replace("Preview ", ""));
    expect(order).toEqual(["Announcements", "Committee"]);
    expect(within(document.getElementById("slide-second")!).getByRole("switch")).not.toBeChecked();
    expect(within(document.getElementById("slide-custom")!).getByRole("switch")).toBeChecked();

    // Verify held revision survives by clicking Save Changes and checking the POST /layout payload
    fireEvent.click(screen.getByRole("button", { name: /^Save Changes/ }));
    await waitFor(() => {
      const saveCall = fetchMock.mock.calls.find(
        ([u, init]) => String(u).endsWith("/layout") && init?.method === "POST" && JSON.parse(String(init.body)).changes.length === 2,
      );
      expect(saveCall).toBeDefined();
      const sent = JSON.parse(String(saveCall![1]!.body));
      expect(sent.expectedRevision).toBe("rev-after-toggle");
      expect(sent.changes).toEqual([
        { id: "second", displayOrder: 1, isEnabled: false, section: "Opening" },
        { id: "custom", displayOrder: 2, isEnabled: true, section: "Opening" },
      ]);
    });
  });
});
