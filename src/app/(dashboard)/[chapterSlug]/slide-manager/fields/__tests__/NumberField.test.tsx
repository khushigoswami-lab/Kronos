import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NumberField } from "../NumberField";
import type { PythonFieldDef } from "../types";

const baseField: PythonFieldDef = {
  key: "timer",
  label: "Timer (seconds)",
  type: "number",
  default: "30",
};

function renderField(
  value: string | undefined,
  onChange = vi.fn(),
  field: PythonFieldDef = baseField
) {
  render(
    <NumberField
      field={field}
      value={value}
      onChange={onChange}
      chapterId="chapter-1"
      slideId="slide-46"
    />
  );
  return { onChange };
}

describe("NumberField", () => {
  it("renders with label", () => {
    renderField("30");
    expect(screen.getByText("Timer (seconds)")).toBeInTheDocument();
  });

  it("shows the current value in the input", () => {
    renderField("42");
    expect(screen.getByRole("textbox")).toHaveValue("42");
  });

  it("falls back to default when value is undefined", () => {
    renderField(undefined);
    expect(screen.getByRole("textbox")).toHaveValue("30");
  });

  it("falls back to empty when no value and no default", () => {
    const fieldNoDefault: PythonFieldDef = {
      key: "timer",
      label: "Timer",
      type: "number",
    };
    renderField(undefined, vi.fn(), fieldNoDefault);
    expect(screen.getByRole("textbox")).toHaveValue("");
  });

  it("calls onChange with numeric input", async () => {
    const user = userEvent.setup();
    const { onChange } = renderField("");
    const input = screen.getByRole("textbox");
    await user.type(input, "5");
    expect(onChange).toHaveBeenCalledWith("5");
  });

  it("rejects non-numeric characters (strips letters)", async () => {
    const user = userEvent.setup();
    const { onChange } = renderField("");
    const input = screen.getByRole("textbox");
    await user.type(input, "a1b2");
    // Only numeric characters should be passed through
    const lastCall = onChange.mock.calls[onChange.mock.calls.length - 1];
    expect(lastCall[0]).toMatch(/^\d*$/);
  });

  it("sets inputMode=numeric for mobile keyboards", () => {
    renderField("30");
    expect(screen.getByRole("textbox")).toHaveAttribute("inputMode", "numeric");
  });
});
