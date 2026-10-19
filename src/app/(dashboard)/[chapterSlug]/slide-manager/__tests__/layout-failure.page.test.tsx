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
import { layoutFixture } from './layout-fixture';
import type { SlideDefinition } from '@/hooks/useSlideDefinitions';

afterEach(() => vi.unstubAllGlobals());

it.each([true, false])('cold load awaits metadata and retries incomplete inventory boundedly (recovers=%s)', async recovers => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const rows = ['old', 'new'].map((id, index) => ({ id, chapterId: 'chapter', slideKey: id, label: id,
    section: 'Opening', displayOrder: index + 1, slideType: 'STATIC', templateKey: 'blank',
    isCustom: true, isEnabled: true, config: {}, masterLayoutId: null } as SlideDefinition));
  let reads = 0;
  let layoutReads = 0;
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  let retryRelease!: () => void;
  const retryHold = new Promise<void>(resolve => { retryRelease = resolve; });
  vi.stubGlobal('fetch', async (input: string | URL | Request) => {
    const url = String(input);
    if (url.endsWith('/layout')) { layoutReads++; return Response.json(layoutFixture(rows, ['Opening'])); }
    if (url.endsWith('slide-sections')) return Response.json({ sections: ['Opening'] });
    if (url.includes('slide-definitions?')) {
      reads++;
      if (reads === 1) await hold;
      else await retryHold;
      return Response.json({ data: recovers && reads > 1 ? rows : rows.slice(0, 1), sections: ['Opening'] });
    }
    throw new Error(`Unexpected fixture request: ${url}`);
  });
  const view = render(<QueryClientProvider client={client}><SlideManagerPage /></QueryClientProvider>);
  try {
    await act(async () => { await Promise.resolve(); });
    expect(layoutReads).toBe(0);
    await act(async () => { release(); });
    expect(screen.getByRole('button', { name: 'Add Slide' })).toBeDisabled();
    await waitFor(() => expect(reads).toBe(2));
    expect(screen.getByRole('button', { name: 'Preview old' })).toBeDisabled();
    await act(async () => { retryRelease(); });
    if (recovers) {
      await waitFor(() => expect(screen.getByRole('button', { name: 'Preview new' })).toBeEnabled());
      expect(screen.getByRole('button', { name: 'Preview old' })).toBeEnabled();
      expect(reads).toBe(2);
      await act(async () => { client.setQueryData(['slide-definitions', 'chapter', false, false], { data: rows.slice(0, 1), sections: ['Opening'] }); });
      expect(screen.getByRole('button', { name: 'Preview new' })).toBeEnabled();
    } else {
      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Slide list changed while loading'));
      expect(reads).toBe(3);
      expect(screen.getByRole('button', { name: 'Preview old' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Add Slide' })).toBeDisabled();
      for (let i = 0; i < 3; i++) await act(async () => { view.rerender(<QueryClientProvider client={client}><SlideManagerPage /></QueryClientProvider>); });
      expect(reads).toBe(3);
    }
  } finally { release(); retryRelease(); view.unmount(); client.clear(); }
});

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
