import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

import { SignupWizard, SIGNUP_WIZARD_STEPS } from "./SignupWizard";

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
});
