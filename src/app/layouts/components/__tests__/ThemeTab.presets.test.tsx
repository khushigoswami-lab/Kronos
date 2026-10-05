import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import {
  callsTo,
  installThemeApi,
  LT19,
  LT20,
  makeApiState,
  renderThemeTab,
  type ThemeApiState,
} from "./theme-tab-test-utils";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/hooks/useChapterAudioTrack", () => ({
  useChapterAudioTrack: () => ({ data: null, isLoading: false }),
  useDeleteChapterAudioTrack: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("../../lib/seed-assets", () => ({
  useResolvedAssetUrl: () => null,
  useUrlImage: () => null,
}));
vi.mock("../../lib/assets-context", () => ({
  useChapterAssets: () => ({ upsert: vi.fn() }),
}));

let state: ThemeApiState;

function presetState(): ThemeApiState {
  return makeApiState({
    presets: [structuredClone(LT19), structuredClone(LT20)],
  });
}

async function waitForBar() {
  await screen.findByLabelText("Theme");
}

function themeSelect(): HTMLSelectElement {
  return screen.getByLabelText("Theme") as HTMLSelectElement;
}

async function choosePreset(id: string) {
  fireEvent.change(themeSelect(), { target: { value: id } });
}

beforeEach(() => {
  state = presetState();
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ThemeTab theme bar", () => {
  it("lists the presets and marks the active one", async () => {
    installThemeApi(state);
    renderThemeTab();
    await waitForBar();

    const options = within(themeSelect()).getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(["LT19 · active", "LT20"]);
    expect(themeSelect().value).toBe("p19");
  });

  it("shows 'Current theme' with only Save as new when there are no presets", async () => {
    state.presets = [];
    installThemeApi(state);
    renderThemeTab();

    expect(await screen.findByText("Current theme")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /save as new/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Activate" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Rename" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
  });

  it("makes it obvious when a non-active theme is being edited", async () => {
    installThemeApi(state);
    renderThemeTab();
    await waitForBar();
    expect(screen.getByTestId("theme-editing-status")).toHaveTextContent(/editing lt19/i);
    expect(screen.getByTestId("theme-editing-status")).toHaveTextContent(/active/i);

    await choosePreset("p20");
    await waitFor(() =>
      expect(screen.getByTestId("theme-editing-status")).toHaveTextContent(/editing lt20/i),
    );
    expect(screen.getByTestId("theme-editing-status")).toHaveTextContent(/not active/i);
  });

  it("activates after a confirmation, then refreshes the list and the active theme", async () => {
    installThemeApi(state);
    renderThemeTab();
    await waitForBar();
    await choosePreset("p20");
    await waitFor(() => expect(callsTo(state, "GET", "/theme-presets/p20")).toHaveLength(1));

    fireEvent.click(screen.getByRole("button", { name: "Activate" }));

    expect(window.confirm).toHaveBeenCalledWith("Switch the chapter to LT20? New decks will use it.");
    await waitFor(() => expect(callsTo(state, "POST", "/theme-presets/p20/activate")).toHaveLength(1));
    // list + active theme are refetched
    await waitFor(() => expect(callsTo(state, "GET", "/theme-presets").length).toBeGreaterThanOrEqual(2));
    await waitFor(() => expect(callsTo(state, "GET", "/theme").length).toBeGreaterThanOrEqual(2));
    await waitFor(() =>
      expect(within(themeSelect()).getAllByRole("option").map((o) => o.textContent)).toEqual([
        "LT20 · active",
        "LT19",
      ]),
    );
  });

  it("does not activate when the confirmation is declined", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    installThemeApi(state);
    renderThemeTab();
    await waitForBar();
    await choosePreset("p20");
    await waitFor(() => expect(callsTo(state, "GET", "/theme-presets/p20")).toHaveLength(1));

    fireEvent.click(screen.getByRole("button", { name: "Activate" }));
    expect(callsTo(state, "POST", "/theme-presets/p20/activate")).toHaveLength(0);
  });

  it("saves the active theme as a new one without fromPresetId", async () => {
    installThemeApi(state);
    renderThemeTab();
    await waitForBar();

    fireEvent.click(screen.getByRole("button", { name: /save as new/i }));
    fireEvent.change(screen.getByLabelText("Theme name"), { target: { value: "  LT21  " } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => expect(callsTo(state, "POST", "/theme-presets")).toHaveLength(1));
    expect(callsTo(state, "POST", "/theme-presets")[0].body).toEqual({ name: "LT21" });
    // the new theme becomes the one being edited
    await waitFor(() => expect(themeSelect().value).toBe("p-new-2"));
  });

  it("saves a selected preset as a new one with fromPresetId", async () => {
    installThemeApi(state);
    renderThemeTab();
    await waitForBar();
    await choosePreset("p20");
    await waitFor(() => expect(callsTo(state, "GET", "/theme-presets/p20")).toHaveLength(1));

    fireEvent.click(screen.getByRole("button", { name: /save as new/i }));
    fireEvent.change(screen.getByLabelText("Theme name"), { target: { value: "LT20 copy" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => expect(callsTo(state, "POST", "/theme-presets")).toHaveLength(1));
    expect(callsTo(state, "POST", "/theme-presets")[0].body).toEqual({
      name: "LT20 copy",
      fromPresetId: "p20",
    });
  });

  it("flushes pending edits of the theme before copying it", async () => {
    installThemeApi(state);
    renderThemeTab();
    await waitForBar();
    await screen.findByPlaceholderText("Text displayed on header band…");
    fireEvent.change(screen.getByPlaceholderText("Text displayed on header band…"), {
      target: { value: "Fresh text" },
    });

    fireEvent.click(screen.getByRole("button", { name: /save as new/i }));
    fireEvent.change(screen.getByLabelText("Theme name"), { target: { value: "LT22" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => expect(callsTo(state, "POST", "/theme-presets")).toHaveLength(1));
    const putIndex = state.calls.findIndex((c) => c.method === "PUT");
    const postIndex = state.calls.findIndex((c) => c.method === "POST" && c.path.endsWith("/theme-presets"));
    expect(putIndex).toBeGreaterThan(-1);
    expect(putIndex).toBeLessThan(postIndex);
  });

  it("renames a theme with the latest updatedAt", async () => {
    installThemeApi(state);
    renderThemeTab();
    await waitForBar();
    await choosePreset("p20");
    await waitFor(() => expect(callsTo(state, "GET", "/theme-presets/p20")).toHaveLength(1));

    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    const input = screen.getByLabelText("Theme name") as HTMLInputElement;
    expect(input.value).toBe("LT20");
    fireEvent.change(input, { target: { value: "LT20 final" } });
    fireEvent.click(screen.getByRole("button", { name: "Rename theme" }));

    await waitFor(() => expect(callsTo(state, "PATCH", "/theme-presets/p20")).toHaveLength(1));
    expect(callsTo(state, "PATCH", "/theme-presets/p20")[0].body).toEqual({
      name: "LT20 final",
      expectedUpdatedAt: LT20.updatedAt,
    });
    await waitFor(() =>
      expect(within(themeSelect()).getAllByRole("option").map((o) => o.textContent)).toContain("LT20 final"),
    );
  });

  it("disables Delete for the active theme", async () => {
    installThemeApi(state);
    renderThemeTab();
    await waitForBar();
    expect(screen.getByRole("button", { name: "Delete" })).toBeDisabled();
  });

  it("deletes a non-active theme after a confirmation", async () => {
    installThemeApi(state);
    renderThemeTab();
    await waitForBar();
    await choosePreset("p20");
    await waitFor(() => expect(callsTo(state, "GET", "/theme-presets/p20")).toHaveLength(1));

    const del = screen.getByRole("button", { name: "Delete" });
    expect(del).not.toBeDisabled();
    fireEvent.click(del);

    expect(window.confirm).toHaveBeenCalledWith('Delete "LT20"? This cannot be undone.');
    await waitFor(() => expect(callsTo(state, "DELETE", "/theme-presets/p20")).toHaveLength(1));
    await waitFor(() => expect(themeSelect().value).toBe("p19"));
    expect(screen.queryByRole("option", { name: "LT20" })).not.toBeInTheDocument();
  });
});

describe("ThemeTab editing a preset", () => {
  const HEADER_PLACEHOLDER = "Text displayed on header band…";

  it("loads the preset into the form and saves edits to the preset, not the active theme", async () => {
    installThemeApi(state);
    renderThemeTab();
    await waitForBar();
    await choosePreset("p20");

    const headerInput = (await waitFor(() => {
      const el = screen.getByPlaceholderText(HEADER_PLACEHOLDER) as HTMLInputElement;
      expect(el.value).toBe("Welcome to LT20");
      return el;
    })) as HTMLInputElement;

    fireEvent.change(headerInput, { target: { value: "Edited in LT20" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Theme" }));

    await waitFor(() => expect(callsTo(state, "PATCH", "/theme-presets/p20")).toHaveLength(1));
    const patch = callsTo(state, "PATCH", "/theme-presets/p20")[0].body as {
      brand: Record<string, unknown>;
      expectedUpdatedAt: string;
    };
    expect(patch.expectedUpdatedAt).toBe(LT20.updatedAt);
    expect(patch.brand.headerText).toBe("Edited in LT20");
    expect(patch.brand.colorPrimary).toBe("#3B48AE");
    expect(patch.brand).not.toHaveProperty("id");
    expect(patch.brand).not.toHaveProperty("chapterId");
    expect(callsTo(state, "PUT", "/theme")).toHaveLength(0);
  });

  it("saving a preset round-trips photoShape and keepOutZones, and edits to them reach the preset", async () => {
    const zone = { xIn: 0.2, yIn: 0.1, widthIn: 4.4, heightIn: 1.3 };
    state.presets[1].brand = {
      ...state.presets[1].brand,
      settings: { chromeMode: "BASE_LAYOUT", photoShape: "rect", keepOutZones: [zone] },
    };
    installThemeApi(state);
    renderThemeTab();
    await waitForBar();
    await choosePreset("p20");
    await waitFor(() => expect(screen.getByLabelText("Person photos")).toHaveValue("rect"));
    expect(screen.getByLabelText("Keep-out area 1 width (in)")).toHaveValue(4.4);

    // an unrelated edit must not drop either setting
    fireEvent.change(screen.getByPlaceholderText(HEADER_PLACEHOLDER), { target: { value: "Edited in LT20" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Theme" }));
    await waitFor(() => expect(callsTo(state, "PATCH", "/theme-presets/p20")).toHaveLength(1));
    const first = callsTo(state, "PATCH", "/theme-presets/p20")[0].body as { brand: { settings: Record<string, unknown> } };
    expect(first.brand.settings).toMatchObject({ chromeMode: "BASE_LAYOUT", photoShape: "rect", keepOutZones: [zone] });

    // and an edit to the zones is what the preset stores
    fireEvent.click(screen.getByRole("button", { name: "Add area" }));
    fireEvent.change(screen.getByLabelText("Person photos"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /^(Save Theme|Saved)$/ }));
    await waitFor(() => expect(callsTo(state, "PATCH", "/theme-presets/p20")).toHaveLength(2));
    const second = callsTo(state, "PATCH", "/theme-presets/p20")[1].body as { brand: { settings: Record<string, unknown> } };
    expect(second.brand.settings.photoShape).toBeNull();
    expect(second.brand.settings.keepOutZones).toEqual([zone, { xIn: 0, yIn: 0, widthIn: 4, heightIn: 1 }]);
  });

  it("autosaves preset edits after the debounce", async () => {
    installThemeApi(state);
    renderThemeTab();
    await waitForBar();
    await choosePreset("p20");
    const headerInput = await waitFor(() => {
      const el = screen.getByPlaceholderText(HEADER_PLACEHOLDER) as HTMLInputElement;
      expect(el.value).toBe("Welcome to LT20");
      return el;
    });

    fireEvent.change(headerInput, { target: { value: "Autosaved" } });
    expect(callsTo(state, "PATCH", "/theme-presets/p20")).toHaveLength(0);
    await waitFor(() => expect(callsTo(state, "PATCH", "/theme-presets/p20")).toHaveLength(1), {
      timeout: 3000,
    });
    expect(callsTo(state, "PUT", "/theme")).toHaveLength(0);
  });

  it("keeps using the newest updatedAt for consecutive saves", async () => {
    installThemeApi(state);
    renderThemeTab();
    await waitForBar();
    await choosePreset("p20");
    const headerInput = await waitFor(() => {
      const el = screen.getByPlaceholderText(HEADER_PLACEHOLDER) as HTMLInputElement;
      expect(el.value).toBe("Welcome to LT20");
      return el;
    });

    fireEvent.change(headerInput, { target: { value: "One" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Theme" }));
    await waitFor(() => expect(callsTo(state, "PATCH", "/theme-presets/p20")).toHaveLength(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "Saved" })).toBeInTheDocument());

    fireEvent.change(headerInput, { target: { value: "Two" } });
    fireEvent.click(screen.getByRole("button", { name: "Saved" }));
    await waitFor(() => expect(callsTo(state, "PATCH", "/theme-presets/p20")).toHaveLength(2));
    const [, second] = callsTo(state, "PATCH", "/theme-presets/p20");
    expect((second.body as { expectedUpdatedAt: string }).expectedUpdatedAt).not.toBe(LT20.updatedAt);
  });

  it("edits the active theme through PUT /theme", async () => {
    installThemeApi(state);
    renderThemeTab();
    await waitForBar();
    const headerInput = await screen.findByPlaceholderText(HEADER_PLACEHOLDER);

    fireEvent.change(headerInput, { target: { value: "Active edit" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Theme" }));

    await waitFor(() => expect(callsTo(state, "PUT", "/theme")).toHaveLength(1));
    expect((callsTo(state, "PUT", "/theme")[0].body as { headerText: string }).headerText).toBe("Active edit");
    expect(callsTo(state, "PATCH", "/theme-presets/p19")).toHaveLength(0);
  });

  it("saves a waiting preset edit when the Theme tab is closed", async () => {
    installThemeApi(state);
    const { unmount } = renderThemeTab();
    await waitForBar();
    await choosePreset("p20");
    const headerInput = await waitFor(() => {
      const el = screen.getByPlaceholderText(HEADER_PLACEHOLDER) as HTMLInputElement;
      expect(el.value).toBe("Welcome to LT20");
      return el;
    });

    fireEvent.change(headerInput, { target: { value: "Typed just before closing" } });
    unmount();

    await waitFor(() => expect(callsTo(state, "PATCH", "/theme-presets/p20")).toHaveLength(1));
    const brand = (callsTo(state, "PATCH", "/theme-presets/p20")[0].body as { brand: Record<string, unknown> }).brand;
    expect(brand.headerText).toBe("Typed just before closing");
  });

  it("offers a retry when the preset could not be loaded", async () => {
    const api = installThemeApi(state);
    renderThemeTab();
    await waitForBar();
    const base = api.getMockImplementation()!;
    let failures = 1;
    api.mockImplementation(async (input, init) => {
      if (String(input).endsWith("/theme-presets/p20") && !init?.method && failures-- > 0) {
        return new Response(JSON.stringify({ error: "boom" }), { status: 500 });
      }
      return base(input, init);
    });

    await choosePreset("p20");
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load/i);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect((screen.getByPlaceholderText(HEADER_PLACEHOLDER) as HTMLInputElement).value).toBe("Welcome to LT20"),
    );
  });

  it("shows a reload message and reloads the preset when it changed elsewhere (409)", async () => {
    installThemeApi(state);
    renderThemeTab();
    await waitForBar();
    await choosePreset("p20");
    const headerInput = await waitFor(() => {
      const el = screen.getByPlaceholderText(HEADER_PLACEHOLDER) as HTMLInputElement;
      expect(el.value).toBe("Welcome to LT20");
      return el;
    });

    // Someone else changed the preset in the meantime.
    state.presets[1].brand = { colorPrimary: "#3B48AE", headerText: "Changed by someone else" };
    state.patchStatus = 409;
    fireEvent.change(headerInput, { target: { value: "My edit" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Theme" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/changed somewhere else/i);
    await waitFor(() =>
      expect((screen.getByPlaceholderText(HEADER_PLACEHOLDER) as HTMLInputElement).value).toBe(
        "Changed by someone else",
      ),
    );
  });

  it("shows the API message when creating a theme with a taken name (409)", async () => {
    state.postStatus = 409;
    installThemeApi(state);
    renderThemeTab();
    await waitForBar();

    fireEvent.click(screen.getByRole("button", { name: /save as new/i }));
    fireEvent.change(screen.getByLabelText("Theme name"), { target: { value: "Raced name" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/already/i);
  });
});
