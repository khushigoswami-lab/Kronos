import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    module: {
      findMany: vi.fn().mockResolvedValue([
        {
          key: "traffic-lights",
          name: "Traffic Light",
          description: "Weekly red/amber/green performance scoring for every member.",
          pricePerMemberPerTenure: { toNumber: () => 20 },
          subFeatures: [{ name: "Evolution" }, { name: "Scoring System" }, { name: "Members" }],
        },
        {
          key: "ppt",
          name: "PPT Suite",
          description: "Builds the weekly meeting slide deck — seating, profiles, and layouts included.",
          pricePerMemberPerTenure: { toNumber: () => 30 },
          subFeatures: [{ name: "Seating Arrangement" }, { name: "Layouts" }],
        },
      ]),
    },
  },
}));

import { ModuleShowcase } from "./ModuleShowcase";

describe("ModuleShowcase", () => {
  it("renders modules, their plain-language subtitle, and sub-features fetched live from the database", async () => {
    const ui = await ModuleShowcase();
    render(ui);

    expect(screen.getByText("Traffic Light")).toBeInTheDocument();
    expect(screen.getByText("₹20.00")).toBeInTheDocument();
    expect(screen.getByText("Evolution")).toBeInTheDocument();
    expect(
      screen.getByText("Weekly red/amber/green performance scoring for every member.")
    ).toBeInTheDocument();

    expect(screen.getByText("PPT Suite")).toBeInTheDocument();
    expect(screen.getByText("Seating Arrangement")).toBeInTheDocument();

    expect(screen.queryByText(/three modules/i)).not.toBeInTheDocument();
    expect(screen.getByText(/two modules, priced where it counts/i)).toBeInTheDocument();
    expect(screen.getByText("Terms & Conditions")).toBeInTheDocument();
    expect(screen.getByText(/Training Included/i)).toBeInTheDocument();
  });

  it("does not throw and still renders when the modules query rejects", async () => {
    const { prisma } = await import("@/lib/prisma");
    vi.mocked(prisma.module.findMany).mockRejectedValueOnce(new Error("db down"));

    await expect(ModuleShowcase()).resolves.toBeDefined();
  });
});
