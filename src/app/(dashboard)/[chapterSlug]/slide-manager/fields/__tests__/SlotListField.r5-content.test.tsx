import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SlotListField } from "../SlotListField";
import type { PythonFieldDef } from "../types";

// R5 item 7: slide 148 showed "29 July 202" - the date text input was capped at
// 11 characters, silently dropping the last digit of a spelled-out date.
const field: PythonFieldDef = { key: "slot_list", label: "Rotation Slots", type: "slot_list", count: 4 };

describe("SlotListField date input does not drop typed characters", () => {
  it("accepts a 12-character spelled-out date without truncating it", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <SlotListField
        field={field}
        value={[{ date: "", names: "A" }]}
        onChange={onChange}
        chapterId="c"
        slideId="s"
      />,
    );
    const dateInput = screen.getByLabelText("Slot 1 date") as HTMLInputElement;
    await user.type(dateInput, "29 July 2026");
    expect(dateInput.value).toBe("29 July 2026");
    expect(dateInput.maxLength === -1 || dateInput.maxLength >= 20).toBe(true);
  });

  it("commits a typed spelled-out date as canonical dd-MMM-yyyy on blur", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <SlotListField
        field={field}
        value={[{ date: "", names: "A" }]}
        onChange={onChange}
        chapterId="c"
        slideId="s"
      />,
    );
    const dateInput = screen.getByLabelText("Slot 1 date");
    await user.type(dateInput, "29 July 2026");
    fireEvent.blur(dateInput);
    expect(onChange).toHaveBeenLastCalledWith([{ date: "29-Jul-2026", names: "A" }]);
  });
});
