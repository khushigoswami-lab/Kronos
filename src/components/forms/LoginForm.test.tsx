import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LoginForm } from "./LoginForm";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("next-auth/react", () => ({ signIn: vi.fn() }));

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe("LoginForm", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/login");
    vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("labels the implemented recovery destination as password help", () => {
    render(<LoginForm />);

    expect(screen.getByRole("link", { name: "Password help" })).toHaveAttribute(
      "href",
      "/forgot-password",
    );
  });

  it("explains AccessDenied when a protected page redirects to sign in", () => {
    window.history.replaceState(null, "", "/login?error=AccessDenied");
    render(<LoginForm />);
    expect(screen.getByText("You do not have access to that page. Sign in with an account that does, or ask your chapter admin.")).toBeVisible();
  });

  it.each(["", "error=OtherError"])("does not show the AccessDenied message for query %s", (query) => {
    window.history.replaceState(null, "", `/login?${query}`);
    render(<LoginForm />);
    expect(screen.queryByText(/You do not have access to that page/)).not.toBeInTheDocument();
  });
});
