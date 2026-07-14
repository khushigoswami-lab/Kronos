import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import AuthLayout from "./layout";

describe("AuthLayout", () => {
  it("shows the BNI Chapter Management title and subtitle, not TLR Tracker", () => {
    render(
      <AuthLayout>
        <div>child content</div>
      </AuthLayout>,
    );
    expect(screen.getByRole("heading", { name: "BNI Chapter Management" })).toBeInTheDocument();
    expect(
      screen.getByText("Meeting, Scoring & Slide Management for BNI Chapters"),
    ).toBeInTheDocument();
    expect(screen.queryByText("TLR Tracker")).not.toBeInTheDocument();
    expect(screen.queryByText("Traffic Light Report Management System")).not.toBeInTheDocument();
  });

  it("still renders the BNI badge and children", () => {
    render(
      <AuthLayout>
        <div>child content</div>
      </AuthLayout>,
    );
    expect(screen.getByText("BNI")).toBeInTheDocument();
    expect(screen.getByText("child content")).toBeInTheDocument();
  });
});
