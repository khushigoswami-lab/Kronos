import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { WelcomeHeader } from "./WelcomeHeader";

describe("WelcomeHeader", () => {
  it("shows 'Chapter Management' wordmark without BNI or Kronos", () => {
    render(<WelcomeHeader />);
    expect(screen.getByText("Chapter Management")).toBeInTheDocument();
    expect(screen.queryByText("BNI")).not.toBeInTheDocument();
    expect(screen.queryByText("Kronos")).not.toBeInTheDocument();
  });

  it("links the brand mark to the public home page", () => {
    render(<WelcomeHeader />);
    const brand = screen.getByRole("link", { name: /Chapter Management/i });
    expect(brand).toHaveAttribute("href", "/");
  });

  it("exposes About, Features, Benefits, and Contact nav anchors", () => {
    render(<WelcomeHeader />);
    expect(screen.getByRole("link", { name: "About" })).toHaveAttribute(
      "href",
      "/#about",
    );
    expect(screen.getByRole("link", { name: "Features" })).toHaveAttribute(
      "href",
      "/#features",
    );
    expect(screen.getByRole("link", { name: "Benefits" })).toHaveAttribute(
      "href",
      "/#benefits",
    );
    expect(screen.getByRole("link", { name: "Contact" })).toHaveAttribute(
      "href",
      "/#contact",
    );
  });

  it("keeps the How it works nav link", () => {
    render(<WelcomeHeader />);
    expect(screen.getByRole("link", { name: "How it works" })).toHaveAttribute(
      "href",
      "/#how-it-works",
    );
  });

  it("shows a prominent Login button to the existing auth flow", () => {
    render(<WelcomeHeader />);
    const login = screen.getByRole("link", { name: "Log in" });
    expect(login).toHaveAttribute("href", "/login");
  });

  it("shows Powered by TechnoDoc branding badge linking to technodoc.in", () => {
    render(<WelcomeHeader />);
    expect(screen.getByText("Powered by")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Powered by TechnoDoc/i });
    expect(link).toHaveAttribute("href", "https://technodoc.in");
  });
});
