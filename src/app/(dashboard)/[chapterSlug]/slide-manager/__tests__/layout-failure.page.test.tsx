import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { StrictMode } from "react";

vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: "chapter" }) }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { role: "CHAPTER_ADMIN" } } }) }));
vi.mock("@/hooks/useSlideHealth", () => ({ useSlideHealth: () => ({ data: { rows: [] } }) }));
vi.mock("../SlideContentPanel", () => ({ SlideContentPanel: () => null }));
vi.mock("../SlidePreviewPanel", () => ({ SlidePreviewPanel: () => null }));
vi.mock("../SequencesPanel", () => ({ SequencesPanel: () => null }));
vi.mock("@/components/ppt/GenerateDeckPanel", () => ({ GenerateDeckPanel: () => null }));
vi.mock("@/components/slide-manager/AddSlideDialog", () => ({ AddSlideDialog: () => null }));
import SlideManagerPage from "../page";

afterEach(() => vi.unstubAllGlobals());

it("initial layout acquisition does not cancel or duplicate an in-flight metadata read", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  client.setQueryData(["slide-definitions", "chapter", false, false], { data: [], sections: ["Opening"] });
  const signals: AbortSignal[] = [];
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/layout")) return Response.json({ definitions: [], sections: [{ id: "Opening", name: "Opening", order: 0 }], revision: "r1" });
    if (url.endsWith("slide-sections")) return Response.json({ sections: ["Opening"] });
    if (url.includes("slide-definitions?")) {
      signals.push(init!.signal as AbortSignal);
      await hold;
      return Response.json({ data: [], sections: ["Opening"] });
    }
    throw new Error(`Unexpected fixture request: ${url}`);
  });
  const view = render(<QueryClientProvider client={client}><SlideManagerPage /></QueryClientProvider>);
  try {
    await act(async () => { release(); });
    await waitFor(() => expect(screen.getByRole("button", { name: "Add Slide" })).toBeEnabled());
    expect(signals).toHaveLength(1);
    expect(signals[0].aborted).toBe(false);
  } finally { view.unmount(); client.clear(); }
});

// Restarting the baseline effect on failure would exceed the request bound;
// accepting a malformed snapshot would remove the visible error/Reload state.
it.each(["HTTP 500", "unexpected body"])("layout %s shows an error without a render or refetch loop", async failure => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  let layoutReads = 0;
  let metadataReads = 0;
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    if (url.endsWith("/layout")) {
      layoutReads++;
      return Response.json(failure === "HTTP 500" ? { error: "Unavailable" } : { data: [] }, { status: failure === "HTTP 500" ? 500 : 200 });
    }
    if (url.endsWith("slide-sections")) return Response.json({ sections: ["Opening"] });
    if (url.includes("slide-definitions?")) {
      metadataReads++;
      return Response.json({ data: [], sections: ["Opening"] });
    }
    throw new Error(`Unexpected fixture request: ${url}`);
  }));
  const tree = <StrictMode><QueryClientProvider client={client}><SlideManagerPage /></QueryClientProvider></StrictMode>;
  const view = render(tree);
  try {
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Failed to load slide layout"));
    for (let i = 0; i < 5; i++) await act(async () => { view.rerender(<StrictMode><QueryClientProvider client={client}><SlideManagerPage /></QueryClientProvider></StrictMode>); });
    expect(layoutReads).toBeGreaterThan(0);
    expect(layoutReads).toBeLessThanOrEqual(2);
    expect(metadataReads).toBeLessThanOrEqual(3);
    const before = layoutReads;
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    await waitFor(() => expect(layoutReads).toBe(before + 1));
    await waitFor(() => expect(screen.getByRole("button", { name: "Reload" })).toBeEnabled());
    expect(screen.getByRole("alert")).toHaveTextContent("Failed to load slide layout");
  } finally {
    view.unmount(); client.clear();
  }
});
