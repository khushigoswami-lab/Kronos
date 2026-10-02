import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import AdminDashboardPage from "./page";

describe("AdminDashboardPage", () => {
  it("links Global Settings to the implemented editor route", () => {
    render(<AdminDashboardPage />);

    expect(screen.getByRole("link", { name: /Global Settings/i })).toHaveAttribute(
      "href",
      "/admin/global-settings",
    );
  });
});
