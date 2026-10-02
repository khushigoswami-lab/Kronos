import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ForgotPasswordPage from "./page";

vi.mock("@/lib/branding", () => ({
  getSupportEmail: () => "support@example.test",
}));

describe("ForgotPasswordPage", () => {
  it("routes a chapter-admin request to the platform-admin reset handoff", () => {
    render(<ForgotPasswordPage />);

    expect(screen.getByRole("heading", { name: "Password help" })).toBeInTheDocument();
    expect(screen.getByText(/chapter administrator to pass your password-reset request/i)).toBeInTheDocument();
    expect(screen.getByText(/platform administrator arranges a temporary password/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/email/i)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Contact support" })).toHaveAttribute(
      "href",
      "mailto:support@example.test",
    );
    expect(screen.getByRole("link", { name: "Back to sign in" })).toHaveAttribute("href", "/login");
  });
});
