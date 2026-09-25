import { beforeAll, describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

import { SignupWizard, SIGNUP_WIZARD_STEPS } from "./SignupWizard";

beforeAll(() => {
  // Radix Select needs these in jsdom
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  HTMLElement.prototype.scrollIntoView ??= () => {};
});

describe("SignupWizard", () => {
  it("does not include a Leadership team / LT setup step", () => {
    expect(SIGNUP_WIZARD_STEPS).not.toContain("Leadership team");
    expect(SIGNUP_WIZARD_STEPS).toEqual([
      "License & pack details",
      "Chapter & admin email",
      "Meeting day",
      "Admin details",
    ]);

    render(<SignupWizard />);

    expect(screen.queryByText("Leadership team")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/number of lt roles/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/skip lt setup/i)).not.toBeInTheDocument();
    expect(screen.getByText(/step 1 of 4/i)).toBeInTheDocument();
  });

  it("Create account is type=button so Continue→submit morph cannot flash empty-field errors", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ available: true }),
      }),
    );

    render(<SignupWizard />);

    await user.click(screen.getByRole("combobox", { name: /member band/i }));
    await user.click(await screen.findByRole("option", { name: /71–80 members/i }));
    await user.click(screen.getByRole("button", { name: /continue/i }));

    await user.type(screen.getByLabelText(/chapter name/i), "Test Chapter");
    await user.type(screen.getByLabelText(/admin email/i), "admin@example.com");
    await user.click(screen.getByRole("button", { name: /continue/i }));

    await user.click(screen.getByRole("combobox", { name: /meeting day/i }));
    await user.click(await screen.findByRole("option", { name: /wednesday/i }));
    await user.click(screen.getByRole("button", { name: /continue/i }));

    expect(screen.getByText(/step 4 of 4/i)).toBeInTheDocument();
    const createAccount = screen.getByRole("button", { name: /create account/i });
    expect(createAccount).toHaveAttribute("type", "button");
    expect(screen.queryByText(/first name is required/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/last name is required/i)).not.toBeInTheDocument();
  });
});
