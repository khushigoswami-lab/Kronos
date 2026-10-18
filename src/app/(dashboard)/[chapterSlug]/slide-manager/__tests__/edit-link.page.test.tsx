import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { layoutFixture } from "./layout-fixture";
import type { SlideDefinition, SlideDefinitionsResponse } from "@/hooks/useSlideDefinitions";

const state = vi.hoisted(() => ({
  definitions: undefined as SlideDefinitionsResponse | undefined,
  chapterId: "chapter",
}));
const queryClient = { invalidateQueries: vi.fn(), refetchQueries: vi.fn().mockResolvedValue(undefined), getQueryData: vi.fn(() => (state.definitions ?? { data: [] })) };
const mutation = { mutateAsync: vi.fn().mockResolvedValue({}), mutate: vi.fn(), isPending: false };
const committed = new Map<string,{config:Record<string,unknown>;revision:number}>();
vi.mock("@/hooks/useSlideDefinitions", () => ({
  useSlideDefinitions: () => ({ data: state.definitions, isLoading: !state.definitions }),
  useUpdateSlide: () => mutation, useReorderSlides: () => mutation,
  useCreateSlide: () => mutation, useDeleteSlide: () => mutation, useCloneSlide: () => mutation,
  useRestoreSlides: () => mutation,
}));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: state.chapterId }) }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { role: "CHAPTER_ADMIN" } } }) }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({}), useQueryClient: () => queryClient }));
vi.mock("@/hooks/useSlideHealth", () => ({ useSlideHealth: () => ({ data: { rows: [] } }) }));
vi.mock("@/hooks/useSlideSections", () => ({ useSlideSections: () => ({ sections: ["Stats"] }) }));
vi.mock("@/hooks/useSlideSchemas", () => ({ useSchemaForSlide: () => ({
  schema: { fields: [{ key: "stats", label: "Stats", type: "stat_list" }] }, isLoading: false, error: null,
}) }));
vi.mock("@/components/ppt/GenerateDeckPanel", () => ({ GenerateDeckPanel: () => null }));
vi.mock("../SequencesPanel", () => ({ SequencesPanel: () => null }));
vi.mock("../SlidePreviewPanel", () => ({ SlidePreviewPanel: () => null }));
vi.mock("@/components/slide-manager/AddSlideDialog", () => ({ AddSlideDialog: () => null }));

import SlideManagerPage from "../page";

function stats(key: string, extra: Partial<SlideDefinition> = {}): SlideDefinition {
  return { id: key, chapterId: "chapter", slideKey: key,
    label: key === "slide_28_global_stats" ? "Global stats" : "India stats",
    slideType: "DATA_DRIVEN", section: "Stats", templateKey: "stats", displayOrder: 28,
    isEnabled: true, isCustom: false, masterLayoutId: null,
    config: { stats: [{ value: "11,707", label: "Chapters", _rowId: "stat-1" }] }, ...extra,
  };
}
function loaded(slides: SlideDefinition[]) { state.definitions = { data: slides, sections: ["Stats"] }; }
beforeEach(() => {
  committed.clear();
  mutation.mutateAsync.mockReset().mockImplementation(async (input:{slideId:string;config:Record<string,unknown>;expectedRevision?:number}) => {
    const revision=(input.expectedRevision ?? 0)+1;
    committed.set(input.slideId,{config:input.config,revision});
    return {data:{statsConfigVersion:revision}};
  });
  vi.stubGlobal('fetch',vi.fn(async (input:unknown) => {
    const url=String(input);
    if (url.endsWith("/layout")) return Response.json(layoutFixture(state.definitions?.data ?? [], ["Stats"]));
    if (!url.includes('?stats=true')) return new Response('{}');
    const id=url.split('/').at(-1)!.split('?')[0];
    const saved=committed.get(id);
    const source=state.definitions?.data.find(row=>row.id===id);
    return new Response(JSON.stringify({data:{config:saved?.config ?? source?.config ?? {},statsConfigVersion:saved?.revision ?? 0,centralStats:{available:true,revision:0}}}));
  }));
  state.definitions = undefined;
  state.chapterId = "chapter";
  window.history.replaceState({}, "", "/kronos/slide-manager");
});
afterEach(()=>vi.unstubAllGlobals());

describe("N04 real page bookmark wiring", () => {
  it.each(["slide_28_global_stats", "slide_29_india_stats"])("opens %s after async definitions arrive, then never reopens on refetch", async (key) => {
    window.history.replaceState({}, "", `?edit=${key}`);
    const view = render(<SlideManagerPage />);
    if (state.definitions) await waitFor(() => expect(screen.getByRole("button", { name: "Add Slide" })).toBeEnabled());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    loaded([stats(key)]);
    view.rerender(<SlideManagerPage />);
    expect(await screen.findByRole("dialog", { name: stats(key).label })).toBeVisible();
    await waitFor(()=>expect(screen.getByLabelText("Stat 1 value")).toBeEnabled());
    fireEvent.change(screen.getByLabelText("Stat 1 value"), { target: { value: "local draft" } });
    loaded([stats(key, { config: { stats: [{ value: "server refetch", label: "Chapters", _rowId: "stat-1" }] } })]);
    view.rerender(<SlideManagerPage />);
    expect(screen.getByLabelText("Stat 1 value")).toHaveValue("local draft");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText(/^Saved /);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    loaded([stats(key)]);
    view.rerender(<SlideManagerPage />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("copy bookmarks wait for their original and open only the original", async () => {
    window.history.replaceState({}, "", "?edit=copy");
    const copy = stats("copy", { label: "Copy stats", copyOfSlideId: "slide_28_global_stats" });
    loaded([copy]);
    const view = render(<SlideManagerPage />);
    if (state.definitions) await waitFor(() => expect(screen.getByRole("button", { name: "Add Slide" })).toBeEnabled());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    loaded([copy, stats("slide_28_global_stats")]);
    view.rerender(<SlideManagerPage />);
    expect(await screen.findByRole("dialog", { name: "Global stats" })).toBeVisible();
    expect(screen.queryByRole("dialog", { name: "Copy stats" })).not.toBeInTheDocument();
  });

  it("Edit original keeps copies readonly and opens the original's actual config", async () => {
    const original = stats("slide_28_global_stats");
    const copy = stats("copy", { label: "Copy stats", copyOfSlideId: original.id, copyOf: {
      id: original.id, slideKey: original.slideKey, label: original.label, section: "Stats", displayOrder: 28,
    }, config: { stats: [{ value: "stale copy value", label: "Chapters", _rowId: "stat-1" }] } });
    loaded([original, copy]);
    render(<SlideManagerPage />);
    if (state.definitions) await waitFor(() => expect(screen.getByRole("button", { name: "Add Slide" })).toBeEnabled());
    expect(screen.queryByRole("button", { name: "Edit content for Copy stats" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Edit original/i }));
    expect(await screen.findByRole("dialog", { name: "Global stats" })).toBeVisible();
    expect(screen.getByLabelText("Stat 1 value")).toHaveValue("11,707");
  });

  it("Edit original follows the original id even when expanded metadata has a stale slide key", async () => {
    const original = stats("slide_28_global_stats");
    const other = stats("slide_29_india_stats");
    const copy = stats("copy", { label: "Copy stats", copyOfSlideId: original.id, copyOf: {
      id: original.id, slideKey: other.slideKey, label: original.label, section: "Stats", displayOrder: 28,
    } });
    loaded([original, other, copy]);
    render(<SlideManagerPage />);
    if (state.definitions) await waitFor(() => expect(screen.getByRole("button", { name: "Add Slide" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /Edit original/i }));
    expect(await screen.findByRole("dialog", { name: "Global stats" })).toBeVisible();
    expect(screen.queryByRole("dialog", { name: "India stats" })).not.toBeInTheDocument();
  });

  it("Edit original fails closed when expanded metadata disagrees with the copy's original id", async () => {
    const original = stats("slide_28_global_stats");
    const other = stats("slide_29_india_stats");
    const copy = stats("copy", { label: "Copy stats", copyOfSlideId: original.id, copyOf: {
      id: other.id, slideKey: other.slideKey, label: other.label, section: "Stats", displayOrder: 29,
    } });
    loaded([original, other, copy]);
    render(<SlideManagerPage />);
    if (state.definitions) await waitFor(() => expect(screen.getByRole("button", { name: "Add Slide" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /Edit original/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does not open data belonging to a previously selected chapter", async () => {
    window.history.replaceState({}, "", "?edit=slide_28_global_stats");
    loaded([stats("slide_28_global_stats", { chapterId: "old-chapter" })]);
    render(<SlideManagerPage />);
    if (state.definitions) await waitFor(() => expect(screen.getByRole("button", { name: "Add Slide" })).toBeEnabled());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("late bookmark data never replaces an editor the user already opened", async () => {
    window.history.replaceState({}, "", "?edit=slide_28_global_stats");
    loaded([stats("slide_29_india_stats")]);
    const view = render(<SlideManagerPage />);
    if (state.definitions) await waitFor(() => expect(screen.getByRole("button", { name: "Add Slide" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /Edit content/i }));
    expect(await screen.findByRole("dialog", { name: "India stats" })).toBeVisible();
    await waitFor(()=>expect(screen.getByLabelText("Stat 1 value")).toBeEnabled());
    fireEvent.change(screen.getByLabelText("Stat 1 value"), { target: { value: "India draft" } });
    loaded([stats("slide_29_india_stats"), stats("slide_28_global_stats")]);
    view.rerender(<SlideManagerPage />);
    expect(screen.getByRole("dialog", { name: "India stats" })).toBeVisible();
    expect(screen.getByLabelText("Stat 1 value")).toHaveValue("India draft");
  });

  it("a manually closed editor consumes a still-loading bookmark", async () => {
    window.history.replaceState({}, "", "?edit=slide_28_global_stats");
    loaded([stats("slide_29_india_stats")]);
    const view = render(<SlideManagerPage />);
    if (state.definitions) await waitFor(() => expect(screen.getByRole("button", { name: "Add Slide" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /Edit content/i }));
    await screen.findByRole("dialog", { name: "India stats" });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    loaded([stats("slide_29_india_stats"), stats("slide_28_global_stats")]);
    view.rerender(<SlideManagerPage />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("reopening before refetch uses the locally saved config", async () => {
    loaded([stats("slide_28_global_stats")]);
    render(<SlideManagerPage />);
    if (state.definitions) await waitFor(() => expect(screen.getByRole("button", { name: "Add Slide" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /Edit content/i }));
    await screen.findByRole("dialog", { name: "Global stats" });
    await waitFor(()=>expect(screen.getByLabelText("Stat 1 value")).toBeEnabled());
    fireEvent.change(screen.getByLabelText("Stat 1 value"), { target: { value: "saved value" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText(/^Saved /);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Edit content/i }));
    await screen.findByRole("dialog", { name: "Global stats" });
    expect(screen.getByLabelText("Stat 1 value")).toHaveValue("saved value");
    expect(screen.queryByText(/^Saved /)).not.toBeInTheDocument();
  });
});
