import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SlotListField } from "../SlotListField";
import type { PythonFieldDef, SlotItem } from "../types";

const baseField: PythonFieldDef = {
  key: "slot_list",
  label: "Rotation Slots (4 weeks)",
  type: "slot_list",
  count: 4,
};

function renderField(
  value: SlotItem[] | undefined,
  onChange = vi.fn()
) {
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

  it("renders existing slots with date/names/team_label", () => {
    renderField([
      { date: "01-04-2026", names: "Alice, Bob", team_label: "Power Team" },
    ]);
    expect(screen.getByDisplayValue("01-04-2026")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Alice, Bob")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Power Team")).toBeInTheDocument();
  });

  it("appends a blank slot on Add", async () => {
    const user = userEvent.setup();
    const { onChange } = renderField([]);
    const addBtn = screen.getByText(/Add Slot/i);
    await user.click(addBtn);
    expect(onChange).toHaveBeenCalledTimes(1);
    const arg = onChange.mock.calls[0][0];
    expect(Array.isArray(arg)).toBe(true);
    expect(arg.length).toBe(1);
    expect(arg[0]).toEqual({ date: "", names: "", team_label: "" });
  });

  it("enforces count cap (soft) — won't add beyond cap", async () => {
    const full: SlotItem[] = [
      { date: "01", names: "a", team_label: "" },
      { date: "02", names: "b", team_label: "" },
      { date: "03", names: "c", team_label: "" },
      { date: "04", names: "d", team_label: "" },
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
      { date: "01-04-2026", names: "Alice", team_label: "" },
      { date: "08-04-2026", names: "Bob", team_label: "" },
    ];
    const { onChange } = renderField(slots);
    const removeBtn = screen.getByLabelText(/Remove slot 1/i);
    await user.click(removeBtn);
    const arg = onChange.mock.calls[0][0];
    expect(arg).toHaveLength(1);
    expect(arg[0].date).toBe("08-04-2026");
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
