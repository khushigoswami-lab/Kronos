import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SlotListField } from "../SlotListField";
import type { PythonFieldDef, SlotItem } from "../types";

/**
 * C7: Speaker Rotation slot_list — drop team_label, add date picker UI.
 *
 * The slot now has only `date` (rendered as <input type="date">) and `names`
 * (text input). No team_label field anywhere.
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
      { date: "2026-04-01", names: "Alice, Bob" },
    ]);
    expect(screen.getByDisplayValue("2026-04-01")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Alice, Bob")).toBeInTheDocument();
    // No team_label input should exist anywhere.
    expect(screen.queryByLabelText(/team label/i)).not.toBeInTheDocument();
    expect(
      screen.queryByPlaceholderText(/team label/i)
    ).not.toBeInTheDocument();
  });

  it("renders date field as <input type=\"date\">", () => {
    renderField([{ date: "2026-04-01", names: "Alice" }]);
    const dateInput = screen.getByLabelText(/Slot 1 date/i) as HTMLInputElement;
    expect(dateInput.type).toBe("date");
  });

  it("renders names field as a text input", () => {
    renderField([{ date: "2026-04-01", names: "Alice" }]);
    const namesInput = screen.getByLabelText(/Slot 1 names/i) as HTMLInputElement;
    // Default <Input> renders type=text.
    expect(namesInput.type).toBe("text");
  });

  it("emits ISO date string on date picker change", async () => {
    const user = userEvent.setup();
    const { onChange } = renderField([{ date: "", names: "" }]);
    const dateInput = screen.getByLabelText(/Slot 1 date/i) as HTMLInputElement;
    // userEvent.type on date inputs is unreliable across browsers; use fireEvent-equivalent.
    await user.click(dateInput);
    // Set value directly via clipboard-like flow: native HTML date inputs accept
    // the ISO format yyyy-mm-dd. We use type() with the digits for jsdom compat.
    await user.type(dateInput, "2026-05-15");
    // Verify onChange got an ISO date string in one of the calls.
    const lastCall = onChange.mock.calls.at(-1);
    expect(lastCall).toBeDefined();
    const arg = lastCall![0] as SlotItem[];
    expect(arg[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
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
    // Blank slot has date + names only — no team_label.
    expect(arg[0]).toEqual({ date: "", names: "" });
    expect(arg[0]).not.toHaveProperty("team_label");
  });

  it("enforces count cap (soft) — won't add beyond cap", async () => {
    const full: SlotItem[] = [
      { date: "2026-04-01", names: "a" },
      { date: "2026-04-08", names: "b" },
      { date: "2026-04-15", names: "c" },
      { date: "2026-04-22", names: "d" },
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
      { date: "2026-04-01", names: "Alice" },
      { date: "2026-04-08", names: "Bob" },
    ];
    const { onChange } = renderField(slots);
    const removeBtn = screen.getByLabelText(/Remove slot 1/i);
    await user.click(removeBtn);
    const arg = onChange.mock.calls[0][0];
    expect(arg).toHaveLength(1);
    expect(arg[0].date).toBe("2026-04-08");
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
