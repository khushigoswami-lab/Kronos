import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { chapterThemeSettingsSchema } from "@/lib/ppt/chapter-theme-settings";
import {
  callsTo,
  installThemeApi,
  LT19,
  LT20,
  makeActiveTheme,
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

async function renderLoaded() {
  installThemeApi(state);
  renderThemeTab();
  // the Main colour control shows the loaded value once the active theme arrived
  await waitFor(() => expect(screen.getByLabelText("Main colour")).toHaveValue("#111111"));
}

async function saveAndGetPut(): Promise<Record<string, unknown>> {
  // PUT dispatch precedes response/query settlement. A new save must wait for
  // the previous save to finish, and must issue its own distinct request.
  await waitFor(() => expect(screen.getByRole("button", { name: /^(Save Theme|Saved)$/ })).toBeEnabled());
  const before = callsTo(state, "PUT", "/theme").length;
  fireEvent.click(screen.getByRole("button", { name: /^(Save Theme|Saved)$/ }));
  await waitFor(() => expect(callsTo(state, "PUT", "/theme").length).toBe(before + 1));
  await waitFor(() => expect(screen.getByRole("button", { name: "Saved" })).toBeEnabled());
  const calls = callsTo(state, "PUT", "/theme");
  return calls[calls.length - 1].body as Record<string, unknown>;
}

function settingsOf(body: Record<string, unknown>): Record<string, unknown> {
  return body.settings as Record<string, unknown>;
}

function pageNumberOf(body: Record<string, unknown>): Record<string, unknown> {
  return settingsOf(body).pageNumber as Record<string, unknown>;
}

function setNumber(label: string, value: number) {
  fireEvent.change(screen.getByLabelText(label), { target: { value: String(value) } });
}

beforeEach(() => {
  state = makeApiState();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ThemeTab slide chrome", () => {
  it("waits for each save to settle before the helper allows another edit", async () => {
    await renderLoaded();
    const transport = globalThis.fetch;
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await transport(input, init);
      if (init?.method === "PUT") await held;
      return response;
    });
    let settled = false;
    const saving = saveAndGetPut().then((body) => { settled = true; return body; });
    try {
      await waitFor(() => expect(callsTo(state, "PUT", "/theme")).toHaveLength(1));
      expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
      expect(settled).toBe(false);
    } finally {
      release();
      await saving;
    }
    fireEvent.change(screen.getByLabelText("Font"), { target: { value: "Arial" } });
    expect(settingsOf(await saveAndGetPut()).fontFamily).toBe("Arial");
    expect(callsTo(state, "PUT", "/theme")).toHaveLength(2);
  });

  it("defaults to the classic pieces and writes BASE_LAYOUT when the theme picture is chosen", async () => {
    await renderLoaded();
    const classic = screen.getByRole("radio", {
      name: /Classic pieces \(header, footer, background as separate layers\)/,
    });
    const picture = screen.getByRole("radio", { name: /Theme picture on every slide/ });
    expect(classic).toBeChecked();
    expect(picture).not.toBeChecked();
    expect(screen.getByText(/affects every slide in the deck/i)).toBeInTheDocument();

    fireEvent.click(picture);
    const body = await saveAndGetPut();
    expect(settingsOf(body).chromeMode).toBe("BASE_LAYOUT");
  });

  it("writes LEGACY when switching back", async () => {
    state.theme = makeActiveTheme({ settings: { chromeMode: "BASE_LAYOUT" } });
    await renderLoaded();
    expect(screen.getByRole("radio", { name: /Theme picture on every slide/ })).toBeChecked();

    fireEvent.click(screen.getByRole("radio", { name: /Classic pieces/ }));
    const body = await saveAndGetPut();
    expect(settingsOf(body).chromeMode).toBe("LEGACY");
  });

  it("keeps settings keys it does not edit, including unknown ones", async () => {
    const overrides = { "11111111-1111-4111-8111-111111111111": "22222222-2222-4222-8222-222222222222" };
    state.theme = makeActiveTheme({
      settings: {
        chromeMode: "BASE_LAYOUT",
        replaceBackgroundAssetIds: ["asset-old"],
        layoutOverrides: overrides,
        someFutureKey: { nested: true },
      },
    });
    await renderLoaded();

    fireEvent.change(screen.getByLabelText("Font"), { target: { value: "Arial" } });
    const body = await saveAndGetPut();
    expect(settingsOf(body)).toEqual({
      chromeMode: "BASE_LAYOUT",
      replaceBackgroundAssetIds: ["asset-old"],
      layoutOverrides: overrides,
      someFutureKey: { nested: true },
      fontFamily: "Arial",
    });
  });

  it("summarises layout overrides by master name and the replaced backgrounds", async () => {
    state.masters = [
      { id: "11111111-1111-4111-8111-111111111111", name: "Weekly Presentation" },
      { id: "33333333-3333-4333-8333-333333333333", name: "Referrals & Testimonials" },
    ];
    state.theme = makeActiveTheme({
      settings: {
        chromeMode: "BASE_LAYOUT",
        replaceBackgroundAssetIds: ["a1", "a2", "a3"],
        layoutOverrides: {
          "11111111-1111-4111-8111-111111111111": "22222222-2222-4222-8222-222222222222",
          "33333333-3333-4333-8333-333333333333": "44444444-4444-4444-8444-444444444444",
        },
      },
    });
    await renderLoaded();

    expect(
      await screen.findByText("Uses its own layouts for: Weekly Presentation, Referrals & Testimonials"),
    ).toBeInTheDocument();
    expect(screen.getByText("Replaces 3 old backgrounds")).toBeInTheDocument();
  });

  it("shows no summary lines when nothing is replaced or overridden", async () => {
    await renderLoaded();
    expect(screen.queryByText(/Uses its own layouts for/)).not.toBeInTheDocument();
    expect(screen.queryByText(/old background/)).not.toBeInTheDocument();
  });
});

describe("ThemeTab font and colours", () => {
  it("offers font suggestions and writes settings.fontFamily (empty clears it)", async () => {
    state.theme = makeActiveTheme({ settings: { chromeMode: "BASE_LAYOUT", fontFamily: "Calibri" } });
    await renderLoaded();
    const input = screen.getByLabelText("Font") as HTMLInputElement;
    expect(input.value).toBe("Calibri");
    const listId = input.getAttribute("list");
    const options = Array.from(document.querySelectorAll(`datalist#${listId} option`)).map((o) =>
      o.getAttribute("value"),
    );
    expect(options).toEqual(["Arial", "Calibri", "Montserrat"]);

    fireEvent.change(input, { target: { value: "Montserrat" } });
    expect(settingsOf(await saveAndGetPut()).fontFamily).toBe("Montserrat");

    fireEvent.change(input, { target: { value: "" } });
    expect(settingsOf(await saveAndGetPut()).fontFamily).toBeNull();
  });

  it.each([
    ["Main colour", "colorPrimary"],
    ["Text", "colorText"],
    ["Secondary text", "colorSecondary"],
    ["Accent", "colorAccent"],
    ["Background", "colorBackground"],
  ])("writes %s into %s", async (label, field) => {
    await renderLoaded();
    fireEvent.change(screen.getByLabelText(label), { target: { value: "#3b48ae" } });
    const body = await saveAndGetPut();
    expect(body[field]).toBe("#3b48ae");
  });
});

describe("ThemeTab page numbers", () => {
  it("is off by default and switching it on writes a schema-valid default box", async () => {
    await renderLoaded();
    const toggle = screen.getByRole("checkbox", { name: "Show page numbers" });
    expect(toggle).not.toBeChecked();
    expect(screen.queryByLabelText("Page number size (pt)")).not.toBeInTheDocument();

    fireEvent.click(toggle);
    const body = await saveAndGetPut();
    const settings = settingsOf(body);
    expect(chapterThemeSettingsSchema.safeParse(settings).success).toBe(true);
    expect(pageNumberOf(body).enabled).toBe(true);
  });

  it("writes colour, size, box, alignment and digits", async () => {
    state.theme = makeActiveTheme({
      settings: {
        pageNumber: {
          enabled: true,
          xIn: 12,
          yIn: 6.8,
          widthIn: 0.5,
          heightIn: 0.3,
          fontSizePt: 20,
          color: "#ffffff",
          bold: false,
          align: "right",
          minDigits: 2,
          iconAssetId: null,
          iconXIn: null,
          iconYIn: null,
          iconWidthIn: null,
          iconHeightIn: null,
        },
      },
    });
    await renderLoaded();

    fireEvent.change(screen.getByLabelText("Page number colour"), { target: { value: "#112233" } });
    setNumber("Page number size (pt)", 24);
    setNumber("Page number X (in)", 12.1);
    setNumber("Page number Y (in)", 6.9);
    setNumber("Page number width (in)", 0.6);
    setNumber("Page number height (in)", 0.35);
    fireEvent.change(screen.getByLabelText("Page number alignment"), { target: { value: "center" } });
    fireEvent.change(screen.getByLabelText("Page number digits"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Page number bold" }));

    const body = await saveAndGetPut();
    expect(pageNumberOf(body)).toMatchObject({
      enabled: true,
      color: "#112233",
      fontSizePt: 24,
      xIn: 12.1,
      yIn: 6.9,
      widthIn: 0.6,
      heightIn: 0.35,
      align: "center",
      minDigits: 3,
      bold: true,
    });
    expect(chapterThemeSettingsSchema.safeParse(settingsOf(body)).success).toBe(true);
  });

  it("keeps the box inside the slide", async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole("checkbox", { name: "Show page numbers" }));
    setNumber("Page number X (in)", 13.2);
    const body = await saveAndGetPut();
    const pn = pageNumberOf(body) as { xIn: number; widthIn: number };
    expect(pn.xIn + pn.widthIn).toBeLessThanOrEqual(13.333 + 1e-6);
    expect(chapterThemeSettingsSchema.safeParse(settingsOf(body)).success).toBe(true);
  });

  it("uploads an icon with a box and can remove it again", async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole("checkbox", { name: "Show page numbers" }));

    const zone = screen.getByTitle("Upload Page number icon");
    const file = new File(["x"], "icon.png", { type: "image/png" });
    await userEvent.upload(zone.querySelector("input[type=file]") as HTMLInputElement, file);

    await waitFor(() => expect(screen.getByLabelText("Icon width (in)")).toBeInTheDocument());
    let body = await saveAndGetPut();
    expect(pageNumberOf(body)).toMatchObject({ iconAssetId: "asset-icon" });
    const pn = pageNumberOf(body) as Record<string, number>;
    for (const key of ["iconXIn", "iconYIn", "iconWidthIn", "iconHeightIn"]) {
      expect(typeof pn[key]).toBe("number");
    }
    expect(chapterThemeSettingsSchema.safeParse(settingsOf(body)).success).toBe(true);

    setNumber("Icon width (in)", 0.4);
    body = await saveAndGetPut();
    expect(pageNumberOf(body).iconWidthIn).toBe(0.4);

    fireEvent.click(screen.getByRole("button", { name: "Remove icon" }));
    body = await saveAndGetPut();
    expect(pageNumberOf(body)).toMatchObject({
      iconAssetId: null,
      iconXIn: null,
      iconYIn: null,
      iconWidthIn: null,
      iconHeightIn: null,
    });
  });
});

describe("ThemeTab timer style", () => {
  beforeEach(() => {
    state.theme = makeActiveTheme({ timerEnabled: true });
  });

  it("writes the timer background and number colours", async () => {
    await renderLoaded();
    fireEvent.change(screen.getByLabelText("Timer background"), { target: { value: "#3b48ae" } });
    fireEvent.change(screen.getByLabelText("Timer number colour"), { target: { value: "#ffffff" } });
    const body = await saveAndGetPut();
    expect(body.timerBgColor).toBe("#3b48ae");
    expect(body.timerTextColor).toBe("#ffffff");
  });

  it("offers rectangle, rounded, circle and snipped corner shapes", async () => {
    await renderLoaded();
    const select = screen.getByLabelText("Timer shape") as HTMLSelectElement;
    expect(within(select).getAllByRole("option").map((o) => [o.getAttribute("value"), o.textContent])).toEqual([
      ["rect", "Rectangle"],
      ["rounded", "Rounded"],
      ["circle", "Circle"],
      ["snip-top-left", "Snipped corner"],
    ]);
    fireEvent.change(select, { target: { value: "snip-top-left" } });
    expect((await saveAndGetPut()).timerShape).toBe("snip-top-left");
  });

  it("writes the timer font", async () => {
    await renderLoaded();
    fireEvent.change(screen.getByLabelText("Timer font"), { target: { value: "Arial" } });
    expect((await saveAndGetPut()).timerFontFamily).toBe("Arial");
  });

  it("hides the timer style while the countdown timer is off", async () => {
    state.theme = makeActiveTheme({ timerEnabled: false });
    await renderLoaded();
    expect(screen.queryByLabelText("Timer shape")).not.toBeInTheDocument();
  });
});

describe("ThemeTab settings in a named theme", () => {
  it("saves the new settings into the preset brand, not the chapter theme", async () => {
    state.presets = [structuredClone(LT19), structuredClone(LT20)];
    installThemeApi(state);
    renderThemeTab();
    const select = (await screen.findByLabelText("Theme")) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "p20" } });
    await waitFor(() => expect(screen.getByLabelText("Main colour")).toHaveValue("#3b48ae"));

    fireEvent.click(screen.getByRole("radio", { name: /Theme picture on every slide/ }));
    fireEvent.change(screen.getByLabelText("Font"), { target: { value: "Arial" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Theme" }));

    await waitFor(() => expect(callsTo(state, "PATCH", "/theme-presets/p20")).toHaveLength(1));
    const brand = (callsTo(state, "PATCH", "/theme-presets/p20")[0].body as { brand: Record<string, unknown> }).brand;
    expect(brand.settings).toEqual({ chromeMode: "BASE_LAYOUT", fontFamily: "Arial" });
    expect(callsTo(state, "PUT", "/theme")).toHaveLength(0);
  });
});

describe("ThemeTab person photos and keep-out areas", () => {
  const zoneA = { xIn: 0.2, yIn: 0.1, widthIn: 4.4, heightIn: 1.3 };
  const zoneB = { xIn: 9.1, yIn: 0.1, widthIn: 4.1, heightIn: 1.1 };

  it("shows 'As each layout says' by default and writes 'rect' / null for the choices", async () => {
    await renderLoaded();
    const select = screen.getByLabelText("Person photos") as HTMLSelectElement;
    expect(select.value).toBe("");
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "As each layout says",
      "Rectangle, no border",
    ]);

    fireEvent.change(select, { target: { value: "rect" } });
    expect(settingsOf(await saveAndGetPut()).photoShape).toBe("rect");

    fireEvent.change(select, { target: { value: "" } });
    expect(settingsOf(await saveAndGetPut()).photoShape).toBeNull();
  });

  it("starts with no keep-out rows and adds, edits and removes them", async () => {
    await renderLoaded();
    expect(screen.queryByLabelText("Keep-out area 1 X (in)")).not.toBeInTheDocument();
    expect(screen.getByText("Keep text out of these areas")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Add area" }));
    fireEvent.click(screen.getByRole("button", { name: "Add area" }));
    setNumber("Keep-out area 1 X (in)", 0.2);
    setNumber("Keep-out area 1 Y (in)", 0.1);
    setNumber("Keep-out area 1 width (in)", 4.4);
    setNumber("Keep-out area 1 height (in)", 1.3);
    setNumber("Keep-out area 2 X (in)", 9.1);
    setNumber("Keep-out area 2 Y (in)", 0.1);
    setNumber("Keep-out area 2 width (in)", 4.1);
    setNumber("Keep-out area 2 height (in)", 1.1);

    let body = await saveAndGetPut();
    expect(settingsOf(body).keepOutZones).toEqual([zoneA, zoneB]);
    expect(chapterThemeSettingsSchema.safeParse(settingsOf(body)).success).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Remove keep-out area 1" }));
    body = await saveAndGetPut();
    expect(settingsOf(body).keepOutZones).toEqual([zoneB]);
    expect(screen.queryByLabelText("Keep-out area 2 X (in)")).not.toBeInTheDocument();
  });

  it("limits the rows to 10", async () => {
    await renderLoaded();
    for (let i = 0; i < 10; i++) fireEvent.click(screen.getByRole("button", { name: "Add area" }));
    expect(screen.getByRole("button", { name: "Add area" })).toBeDisabled();
    expect(settingsOf(await saveAndGetPut()).keepOutZones).toHaveLength(10);
  });

  it("loads stored values into the controls", async () => {
    state.theme = makeActiveTheme({
      settings: { chromeMode: "BASE_LAYOUT", photoShape: "rect", keepOutZones: [zoneA, zoneB] },
    });
    await renderLoaded();
    expect((screen.getByLabelText("Person photos") as HTMLSelectElement).value).toBe("rect");
    expect(screen.getByLabelText("Keep-out area 1 width (in)")).toHaveValue(4.4);
    expect(screen.getByLabelText("Keep-out area 2 X (in)")).toHaveValue(9.1);
  });

  it("a save of an unrelated edit does not drop photoShape or keepOutZones", async () => {
    state.theme = makeActiveTheme({
      settings: { chromeMode: "BASE_LAYOUT", photoShape: "rect", keepOutZones: [zoneA, zoneB] },
    });
    await renderLoaded();

    fireEvent.change(screen.getByLabelText("Font"), { target: { value: "Arial" } });
    fireEvent.change(screen.getByLabelText("Main colour"), { target: { value: "#3b48ae" } });
    const body = await saveAndGetPut();
    expect(settingsOf(body)).toMatchObject({
      chromeMode: "BASE_LAYOUT",
      fontFamily: "Arial",
      photoShape: "rect",
      keepOutZones: [zoneA, zoneB],
    });
  });

  it("editing the photo shape keeps the zones, and editing a zone keeps the shape", async () => {
    state.theme = makeActiveTheme({
      settings: { chromeMode: "BASE_LAYOUT", photoShape: "rect", keepOutZones: [zoneA] },
    });
    await renderLoaded();

    setNumber("Keep-out area 1 width (in)", 3);
    let body = await saveAndGetPut();
    expect(settingsOf(body).photoShape).toBe("rect");
    expect(settingsOf(body).keepOutZones).toEqual([{ ...zoneA, widthIn: 3 }]);

    fireEvent.change(screen.getByLabelText("Person photos"), { target: { value: "" } });
    body = await saveAndGetPut();
    expect(settingsOf(body).photoShape).toBeNull();
    expect(settingsOf(body).keepOutZones).toEqual([{ ...zoneA, widthIn: 3 }]);
  });
});
