import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NewLayoutDialog } from "../NewLayoutDialog";
import { PPT_TEMPLATES } from "../../lib/ppt-template-defaults";

describe("NewLayoutDialog PowerPoint Templates", () => {
  it("renders all 9 PowerPoint slide templates in the gallery grid", () => {
    render(<NewLayoutDialog onClose={vi.fn()} onSubmit={vi.fn()} />);

    for (const tmpl of PPT_TEMPLATES) {
      expect(screen.getByText(tmpl.name)).toBeInTheDocument();
    }
  });

  it("selects Title Slide template and passes populated document to onSubmit", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    render(<NewLayoutDialog onClose={vi.fn()} onSubmit={onSubmit} />);

    // Select Title Slide
    await user.click(screen.getByText("Title Slide"));

    const nameInput = screen.getByRole("textbox");
    await user.clear(nameInput);
    await user.type(nameInput, "My Title Slide Layout");

    // Click Create Layout
    await user.click(screen.getByRole("button", { name: /create layout/i }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const submitted = onSubmit.mock.calls[0][0];

    expect(submitted.name).toBe("My Title Slide Layout");
    expect(submitted.document).toBeDefined();
    expect(submitted.document.elements.length).toBeGreaterThan(0);

    // Title slide should have "Click to add title" and "Click to add subtitle"
    const textElements = submitted.document.elements.filter((el: any) => el.type === "text");
    expect(textElements.some((el: any) => el.text === "Click to add title")).toBe(true);
    expect(textElements.some((el: any) => el.text === "Click to add subtitle")).toBe(true);
  });

  it("selects Two Content template and passes populated 2-column document to onSubmit", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    render(<NewLayoutDialog onClose={vi.fn()} onSubmit={onSubmit} />);

    // Select Two Content
    await user.click(screen.getByText("Two Content"));

    const nameInput = screen.getByRole("textbox");
    await user.clear(nameInput);
    await user.type(nameInput, "Two Column Feature");

    await user.click(screen.getByRole("button", { name: /create layout/i }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const submitted = onSubmit.mock.calls[0][0];

    expect(submitted.name).toBe("Two Column Feature");
    expect(submitted.document).toBeDefined();

    const textElements = submitted.document.elements.filter((el: any) => el.type === "text");
    expect(textElements.some((el: any) => el.text === "Click to add title")).toBe(true);
    expect(textElements.some((el: any) => el.text.includes("Column 1"))).toBe(true);
    expect(textElements.some((el: any) => el.text.includes("Column 2"))).toBe(true);
  });
});
