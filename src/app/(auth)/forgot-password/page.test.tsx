import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ForgotPasswordPage from "./page";

describe("ForgotPasswordPage", () => {
  it("explains the administrator-assisted reset handoff without asking for an account email", () => {
    render(<ForgotPasswordPage />);

    expect(screen.getByRole("heading", { name: "Password help" })).toBeInTheDocument();
    expect(screen.getByText(/Contact the administrator for your BNI chapter/i)).toBeInTheDocument();
    expect(screen.getByText(/does not change passwords/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/email/i)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to sign in" })).toHaveAttribute("href", "/login");
  });
});
