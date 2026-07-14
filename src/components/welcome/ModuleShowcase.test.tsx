import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ModuleShowcase } from "./ModuleShowcase";

describe("ModuleShowcase", () => {
  it("shows exactly 3 modules with corrected pricing", () => {
    render(<ModuleShowcase />);

    expect(screen.getByText("Traffic Light")).toBeInTheDocument();
    expect(screen.getByText("₹20.00")).toBeInTheDocument();

    expect(screen.getByText("PPT Suite")).toBeInTheDocument();
    expect(screen.getByText("Reports")).toBeInTheDocument();
    expect(screen.getByText("Free")).toBeInTheDocument();
  });

  it("lists the Reports sub-features exactly as approved", () => {
    render(<ModuleShowcase />);
    for (const label of [
      "Events",
      "MC Reports",
      "Kitty (Finance Management)",
      "EduSlots Management",
      "Feature Slots",
      "30 sec",
      "Custom Achievements",
      "Specific Ask",
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it("lists the Traffic Light and PPT Suite sub-features", () => {
    render(<ModuleShowcase />);
    for (const label of ["Evolution", "Scoring System", "Members"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    for (const label of [
      "Seating Arrangement",
      "Profile Form & Profile Reviews",
      "Layouts",
      "Slide Manager",
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });
});
