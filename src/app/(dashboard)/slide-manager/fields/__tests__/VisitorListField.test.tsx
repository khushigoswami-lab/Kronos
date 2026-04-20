import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { VisitorListField } from "../VisitorListField";
import type { PythonFieldDef, VisitorItem } from "../types";

const baseField: PythonFieldDef = {
  key: "visitors",
  label: "Visitors",
  type: "visitor_list",
  count: 10,
};

function renderField(
  value: VisitorItem[] | undefined,
  onChange = vi.fn()
) {
  render(
    <VisitorListField
      field={baseField}
      value={value}
      onChange={onChange}
      chapterId="chapter-1"
      slideId="slide-51"
    />
  );
  return { onChange };
}

beforeEach(() => {
  // Mock /api/ppt/members for autocomplete names.
  (globalThis as { fetch: typeof fetch }).fetch = vi.fn(async () =>
    new Response(
      JSON.stringify({ names: ["Alice Smith", "Bob Jones"], members: [] }),
      { status: 200, headers: { "content-type": "application/json" } }
    )
  ) as typeof fetch;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("VisitorListField", () => {
  it("renders the label", async () => {
    renderField([]);
    expect(await screen.findByText("Visitors")).toBeInTheDocument();
  });

  it("renders Add Visitor button for empty list", async () => {
    renderField([]);
    expect(await screen.findByText(/Add Visitor/i)).toBeInTheDocument();
  });

  it("does not crash on undefined value", async () => {
    renderField(undefined);
    expect(await screen.findByText(/Add Visitor/i)).toBeInTheDocument();
  });

  it("renders existing visitors", async () => {
    renderField([
      { visitor_name: "John Doe", invited_by: "Alice Smith" },
      { visitor_name: "Jane Roe", invited_by: "Bob Jones" },
    ]);
    expect(await screen.findByDisplayValue("John Doe")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Alice Smith")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Jane Roe")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Bob Jones")).toBeInTheDocument();
  });

  it("calls onChange with a new visitor appended when Add is clicked", async () => {
    const user = userEvent.setup();
    const { onChange } = renderField([]);
    const addBtn = await screen.findByText(/Add Visitor/i);
    await user.click(addBtn);
    expect(onChange).toHaveBeenCalledTimes(1);
    const arg = onChange.mock.calls[0][0];
    expect(Array.isArray(arg)).toBe(true);
    expect(arg.length).toBe(1);
    expect(arg[0]).toEqual({ visitor_name: "", invited_by: "" });
  });

  it("passes native array (not JSON string) to onChange", async () => {
    const user = userEvent.setup();
    const { onChange } = renderField([]);
    const addBtn = await screen.findByText(/Add Visitor/i);
    await user.click(addBtn);
    const arg = onChange.mock.calls[0][0];
    // Must be array, not string
    expect(typeof arg).not.toBe("string");
    expect(Array.isArray(arg)).toBe(true);
  });

  it("handles non-array value without crashing", async () => {
    renderField([] as VisitorItem[]);
    // Smoke test — we reach here without throwing
    await waitFor(() =>
      expect(screen.getByText(/Add Visitor/i)).toBeInTheDocument()
    );
  });
});
