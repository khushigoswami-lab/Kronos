import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SlotListField } from "../SlotListField";
import type { PythonFieldDef, SlotItem } from "../types";

/**
 * C7 follow-up: Speaker Rotation date format dd-MMM-yyyy.
 *
 * The slot now has only `date` and `names`. The date sub-field is a *text input*
 * (placeholder "28-Apr-2026") paired with a compact native HTML5 date picker
 * sitting next to it. The text input always displays/stores `dd-MMM-yyyy`.
 *
 * Backwards compat — load detection: stored values may be one of three shapes
 * (`yyyy-mm-dd`, `dd-mm-yyyy`, `dd-MMM-yyyy`); on first render the text input
 * shows them as `dd-MMM-yyyy`. On picker change the stored value is normalised
 * to `dd-MMM-yyyy`.
 */
const baseField: PythonFieldDef = {
  key: "slot_list",
  label: "Rotation Slots (4 weeks)",
  type: "slot_list",
  count: 4,
};

function renderField(value: SlotItem[] | undefined, onChange = vi.fn()) {
  render(
    <SlotListField
      field={baseField}
      value={value}
      onChange={onChange}
      chapterId="chapter-1"
      slideId="slide-61"
    />
  );
  return { onChange };
}

describe("SlotListField", () => {
  it("renders the label", () => {
    renderField([]);
    expect(screen.getByText("Rotation Slots (4 weeks)")).toBeInTheDocument();
  });

  it("renders Add Slot button for empty list", () => {
    renderField([]);
    expect(screen.getByText(/Add Slot/i)).toBeInTheDocument();
  });

  it("does not crash on undefined value", () => {
    renderField(undefined);
    expect(screen.getByText(/Add Slot/i)).toBeInTheDocument();
  });

  it("renders existing slots with date and names — but NOT team_label", () => {
    renderField([
      { date: "10-Apr-2026", names: "Alice, Bob" },
    ]);
    expect(screen.getByDisplayValue("10-Apr-2026")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Alice, Bob")).toBeInTheDocument();
    expect(screen.queryByLabelText(/team label/i)).not.toBeInTheDocument();
    expect(
      screen.queryByPlaceholderText(/team label/i)
    ).not.toBeInTheDocument();
  });

  it("renders the date sub-field as a text input with dd-MMM-yyyy placeholder", () => {
    renderField([{ date: "", names: "" }]);
    const dateInput = screen.getByLabelText("Slot 1 date") as HTMLInputElement;
    expect(dateInput.type).toBe("text");
    expect(dateInput.placeholder).toMatch(/28-Apr-2026/);
  });

  it("renders names field as a text input", () => {
    renderField([{ date: "10-Apr-2026", names: "Alice" }]);
    const namesInput = screen.getByLabelText(/Slot 1 names/i) as HTMLInputElement;
    expect(namesInput.type).toBe("text");
  });

  it("renders a small native date-picker control alongside the text input", () => {
    renderField([{ date: "10-Apr-2026", names: "" }]);
    // We expose the picker via aria-label so it can be discovered by AT but
    // remain compact visually.
    const picker = screen.getByLabelText("Slot 1 date picker") as HTMLInputElement;
    expect(picker.type).toBe("date");
  });

  it("calendar icon click delegates to the date input (label-wrapped)", async () => {
    // Post-deploy fix #4: the picker icon was rendered inside an aria-hidden
    // <span>, which meant clicks on the visible icon did NOT propagate to
    // the underlying <input type="date"> overlay. The fix wraps both the
    // icon and the input in a <label>, so clicks anywhere on the label
    // delegate to the associated input via standard HTML semantics.
    const user = userEvent.setup();
    renderField([{ date: "", names: "" }]);
    const picker = screen.getByLabelText("Slot 1 date picker") as HTMLInputElement;
    // Find the wrapping <label> — it should be a label element.
    const wrapper = picker.closest("label");
    expect(
      wrapper,
      "calendar icon should be inside a <label> that wraps the date input",
    ).not.toBeNull();
    // Simulate clicking the wrapper (where the user actually clicks). With a
    // label-input pair, this fires a click on the input, which jsdom records.
    let inputClicked = 0;
    picker.addEventListener("click", () => {
      inputClicked += 1;
    });
    await user.click(wrapper!);
    expect(inputClicked).toBeGreaterThan(0);
  });

  it("normalises stored yyyy-mm-dd to dd-MMM-yyyy in the displayed text input", () => {
    renderField([{ date: "2026-04-10", names: "Alice" }]);
    const dateInput = screen.getByLabelText("Slot 1 date") as HTMLInputElement;
    expect(dateInput.value).toBe("10-Apr-2026");
  });

  it("normalises stored dd-mm-yyyy (legacy) to dd-MMM-yyyy in the displayed text input", () => {
    renderField([{ date: "10-04-2026", names: "Alice" }]);
    const dateInput = screen.getByLabelText("Slot 1 date") as HTMLInputElement;
    expect(dateInput.value).toBe("10-Apr-2026");
  });

  it("preserves stored dd-MMM-yyyy unchanged on display", () => {
    renderField([{ date: "10-Apr-2026", names: "Alice" }]);
    const dateInput = screen.getByLabelText("Slot 1 date") as HTMLInputElement;
    expect(dateInput.value).toBe("10-Apr-2026");
  });

  it("emits dd-MMM-yyyy when user picks a date in the date picker", () => {
    const { onChange } = renderField([{ date: "", names: "" }]);
    const picker = screen.getByLabelText("Slot 1 date picker") as HTMLInputElement;
    // Native date inputs accept yyyy-mm-dd via fireEvent.change.
    fireEvent.change(picker, { target: { value: "2026-04-15" } });
    const lastCall = onChange.mock.calls.at(-1);
    expect(lastCall).toBeDefined();
    const arg = lastCall![0] as SlotItem[];
    expect(arg[0].date).toBe("15-Apr-2026");
  });

  it("does not shift days due to timezone when the picker emits an ISO date", () => {
    // Regression guard against `new Date("2026-04-15")` being parsed as UTC and
    // displayed as 14-Apr in negative-offset locales. We check the day stays 15.
    const { onChange } = renderField([{ date: "", names: "" }]);
    const picker = screen.getByLabelText("Slot 1 date picker") as HTMLInputElement;
    fireEvent.change(picker, { target: { value: "2026-04-15" } });
    const arg = onChange.mock.calls.at(-1)![0] as SlotItem[];
    expect(arg[0].date).toMatch(/^15-Apr-2026$/);
  });

  it("normalises a typed dd-MMM-yyyy value on blur (passthrough — no format change)", async () => {
    const user = userEvent.setup();
    const { onChange } = renderField([{ date: "", names: "" }]);
    const dateInput = screen.getByLabelText("Slot 1 date") as HTMLInputElement;
    await user.click(dateInput);
    await user.keyboard("30-Apr-2026");
    // userEvent fires onChange after every keystroke; we only care about the
    // final committed value, which we lock in with blur.
    fireEvent.blur(dateInput);
    const arg = onChange.mock.calls.at(-1)![0] as SlotItem[];
    expect(arg[0].date).toBe("30-Apr-2026");
  });

  it("normalises a typed yyyy-mm-dd value to dd-MMM-yyyy on blur", async () => {
    const user = userEvent.setup();
    const { onChange } = renderField([{ date: "", names: "" }]);
    const dateInput = screen.getByLabelText("Slot 1 date") as HTMLInputElement;
    await user.click(dateInput);
    await user.keyboard("2026-04-30");
    fireEvent.blur(dateInput);
    const arg = onChange.mock.calls.at(-1)![0] as SlotItem[];
    expect(arg[0].date).toBe("30-Apr-2026");
  });

  it("normalises a typed dd-mm-yyyy (legacy) value to dd-MMM-yyyy on blur", async () => {
    const user = userEvent.setup();
    const { onChange } = renderField([{ date: "", names: "" }]);
    const dateInput = screen.getByLabelText("Slot 1 date") as HTMLInputElement;
    await user.click(dateInput);
    await user.keyboard("30-04-2026");
    fireEvent.blur(dateInput);
    const arg = onChange.mock.calls.at(-1)![0] as SlotItem[];
    expect(arg[0].date).toBe("30-Apr-2026");
  });

  it("appends a blank slot on Add (with only date + names keys)", async () => {
    const user = userEvent.setup();
    const { onChange } = renderField([]);
    const addBtn = screen.getByText(/Add Slot/i);
    await user.click(addBtn);
    expect(onChange).toHaveBeenCalledTimes(1);
    const arg = onChange.mock.calls[0][0];
    expect(Array.isArray(arg)).toBe(true);
    expect(arg.length).toBe(1);
    expect(arg[0]).toEqual({ date: "", names: "" });
    expect(arg[0]).not.toHaveProperty("team_label");
  });

  it("enforces count cap (soft) — won't add beyond cap", async () => {
    const full: SlotItem[] = [
      { date: "01-Apr-2026", names: "a" },
      { date: "08-Apr-2026", names: "b" },
      { date: "15-Apr-2026", names: "c" },
      { date: "22-Apr-2026", names: "d" },
    ];
    const user = userEvent.setup();
    const { onChange } = renderField(full);
    const addBtn = screen.getByText(/Add Slot/i);
    expect(addBtn).toBeDisabled();
    await user.click(addBtn);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("removes a slot by index", async () => {
    const user = userEvent.setup();
    const slots: SlotItem[] = [
      { date: "01-Apr-2026", names: "Alice" },
      { date: "08-Apr-2026", names: "Bob" },
    ];
    const { onChange } = renderField(slots);
    const removeBtn = screen.getByLabelText(/Remove slot 1/i);
    await user.click(removeBtn);
    const arg = onChange.mock.calls[0][0];
    expect(arg).toHaveLength(1);
    expect(arg[0].date).toBe("08-Apr-2026");
  });

  it("passes native array (not JSON string) to onChange", async () => {
    const user = userEvent.setup();
    const { onChange } = renderField([]);
    await user.click(screen.getByText(/Add Slot/i));
    const arg = onChange.mock.calls[0][0];
    expect(typeof arg).not.toBe("string");
    expect(Array.isArray(arg)).toBe(true);
  });
});
