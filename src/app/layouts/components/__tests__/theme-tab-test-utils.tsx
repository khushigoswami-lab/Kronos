import { vi } from "vitest";
import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeTab } from "../ThemeTab";
import { useChapterTheme, type ChapterThemeData } from "../../hooks/useChapterTheme";

/** Shared fixtures and a stateful fake of the theme + theme-preset APIs for the ThemeTab tests. */

export const CHAPTER_ID = "c1";

export function makeActiveTheme(overrides: Partial<ChapterThemeData> = {}): ChapterThemeData {
  return {
    id: "row1",
    chapterId: CHAPTER_ID,
    logoAssetId: null,
    logoXIn: null,
    logoYIn: null,
    logoWidthIn: null,
    logoOpacity: null,
    logo2AssetId: null,
    logo2XIn: null,
    logo2YIn: null,
    logo2WidthIn: null,
    logo2Opacity: null,
    logos: [],
    headerAssetId: null,
    headerHeightIn: null,
    headerEnabled: false,
    headerOpacity: null,
    footerAssetId: null,
    footerHeightIn: null,
    footerEnabled: false,
    footerOpacity: null,
    bgAssetId: null,
    bgFit: null,
    bgEnabled: false,
    bgOpacity: null,
    gradientEnabled: false,
    gradientColor: null,
    gradientOpacity: null,
    gradientDir: null,
    chapterNameEnabled: false,
    chapterName: null,
    chapterNameXIn: null,
    chapterNameYIn: null,
    chapterNameSizePt: null,
    chapterNameColor: null,
    accentLineEnabled: false,
    accentLineColor: null,
    accentLineThickIn: null,
    colorPrimary: "#111111",
    colorSecondary: null,
    colorAccent: null,
    colorText: null,
    colorBackground: null,
    timerEnabled: false,
    timerSeconds: null,
    timerXIn: null,
    timerYIn: null,
    timerSizeIn: null,
    timerBgColor: null,
    timerTextColor: null,
    timerBorderRadius: null,
    timerShape: null,
    timerDirection: null,
    timerFontFamily: null,
    headerText: null,
    headerTextColor: null,
    headerTextSize: null,
    headerTextBold: false,
    headerTextItalic: false,
    headerTextXIn: null,
    headerTextYIn: null,
    footerText: null,
    footerTextColor: null,
    footerTextSize: null,
    footerTextBold: false,
    footerTextItalic: false,
    footerTextXIn: null,
    footerTextYIn: null,
    ...overrides,
  };
}

export interface FakePreset {
  id: string;
  name: string;
  isActive: boolean;
  updatedAt: string;
  brand: Record<string, unknown>;
}

export interface RecordedCall {
  method: string;
  path: string;
  body: Record<string, unknown> | null;
}

export interface ThemeApiState {
  theme: ChapterThemeData | null;
  presets: FakePreset[];
  calls: RecordedCall[];
  /** Force the next PATCH to answer with this status (e.g. 409). */
  patchStatus: number | null;
  /** Force the next POST /theme-presets to answer with this status. */
  postStatus: number | null;
  /** Master layouts answered by GET /api/master-layout. */
  masters?: Array<{ id: string; name: string }>;
}

export function makeApiState(overrides: Partial<ThemeApiState> = {}): ThemeApiState {
  return {
    theme: makeActiveTheme(),
    presets: [],
    calls: [],
    patchStatus: null,
    postStatus: null,
    ...overrides,
  };
}

export const LT19: FakePreset = {
  id: "p19",
  name: "LT19",
  isActive: true,
  updatedAt: "2026-10-01T10:00:00.000Z",
  brand: { colorPrimary: "#111111" },
};

export const LT20: FakePreset = {
  id: "p20",
  name: "LT20",
  isActive: false,
  updatedAt: "2026-10-02T10:00:00.000Z",
  brand: { colorPrimary: "#3B48AE", headerText: "Welcome to LT20" },
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function summary(p: FakePreset) {
  return { id: p.id, name: p.name, isActive: p.isActive, updatedAt: p.updatedAt };
}

/** Installs a `fetch` fake that behaves like the theme and theme-preset routes. */
export function installThemeApi(state: ThemeApiState) {
  const base = `/api/chapters/${CHAPTER_ID}`;
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = typeof input === "string" ? input : input.toString();
    const method = (init?.method ?? "GET").toUpperCase();
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    state.calls.push({ method, path, body });

    if (path === `/api/uploads/layout-asset?chapterId=${CHAPTER_ID}` && method === "POST") {
      return json({ asset: { id: "asset-icon", filename: "icon.png", url: "/assets/icon.png" } });
    }
    if (path === `/api/master-layout?chapterId=${CHAPTER_ID}`) {
      return json({ layouts: state.masters ?? [], needsBootstrap: false });
    }
    if (path === `${base}/theme`) {
      if (method === "PUT") {
        state.theme = { ...(state.theme ?? makeActiveTheme()), ...(body as Partial<ChapterThemeData>) };
        return json({ data: state.theme });
      }
      return json({ data: state.theme });
    }
    if (path === `${base}/theme-presets`) {
      if (method === "POST") {
        if (state.postStatus) {
          const status = state.postStatus;
          state.postStatus = null;
          return json({ error: "Conflict" }, status);
        }
        const from = body?.fromPresetId
          ? state.presets.find((p) => p.id === body.fromPresetId)
          : null;
        const created: FakePreset = {
          id: `p-new-${state.presets.length}`,
          name: String(body?.name),
          isActive: false,
          updatedAt: "2026-10-03T10:00:00.000Z",
          brand: from ? { ...from.brand } : { colorPrimary: state.theme?.colorPrimary ?? null },
        };
        state.presets.push(created);
        return json({ data: { ...summary(created), brand: created.brand } }, 201);
      }
      // like the API: active first, then by name
      const sorted = [...state.presets].sort(
        (a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name),
      );
      return json({ data: sorted.map(summary) });
    }
    const activate = path.match(new RegExp(`^${base}/theme-presets/([^/]+)/activate$`));
    if (activate && method === "POST") {
      const target = state.presets.find((p) => p.id === activate[1]);
      if (!target) return json({ error: "Not found" }, 404);
      state.presets.forEach((p) => (p.isActive = p.id === target.id));
      state.theme = { ...(state.theme ?? makeActiveTheme()), ...(target.brand as Partial<ChapterThemeData>) };
      return json({ data: { ...summary(target), brand: target.brand } });
    }
    const one = path.match(new RegExp(`^${base}/theme-presets/([^/]+)$`));
    if (one) {
      const target = state.presets.find((p) => p.id === one[1]);
      if (!target) return json({ error: "Not found" }, 404);
      if (method === "PATCH") {
        if (state.patchStatus) {
          const status = state.patchStatus;
          state.patchStatus = null;
          return json({ error: "Theme changed elsewhere" }, status);
        }
        if (body?.expectedUpdatedAt !== target.updatedAt) return json({ error: "Stale" }, 409);
        if (typeof body?.name === "string") target.name = body.name;
        if (body?.brand) target.brand = body.brand as Record<string, unknown>;
        target.updatedAt = `2026-10-04T10:00:0${state.calls.length % 10}.000Z`;
        return json({ data: { ...summary(target), brand: target.brand } });
      }
      if (method === "DELETE") {
        state.presets = state.presets.filter((p) => p.id !== target.id);
        return new Response(null, { status: 204 });
      }
      return json({ data: { ...summary(target), brand: target.brand } });
    }
    return json({ error: `Unhandled ${method} ${path}` }, 500);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

export function callsTo(state: ThemeApiState, method: string, path: string): RecordedCall[] {
  return state.calls.filter((c) => c.method === method && c.path === `/api/chapters/${CHAPTER_ID}${path}`);
}

/** ThemeTab wired to the real `useChapterTheme` hook, the way LayoutsEditor wires it. */
export function ThemeTabHarness({ chapterId = CHAPTER_ID }: { chapterId?: string }) {
  const chapterTheme = useChapterTheme(chapterId);
  return (
    <ThemeTab
      theme={chapterTheme.theme}
      saveStatus={chapterTheme.saveStatus}
      chapterId={chapterId}
      onUpdate={chapterTheme.update}
      onSave={chapterTheme.save}
      onFlush={chapterTheme.flush}
      onReload={chapterTheme.reload}
    />
  );
}

export function renderThemeTab() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ThemeTabHarness />
    </QueryClientProvider>,
  );
}
