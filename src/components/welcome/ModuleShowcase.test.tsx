import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    module: {
      findMany: vi.fn().mockResolvedValue([
        {
          key: "traffic-lights",
          name: "Traffic Light",
          description: "stale catalog copy",
          pricePerMemberPerTenure: { toNumber: () => 20 },
          subFeatures: [{ name: "Evolution" }, { name: "Scoring System" }, { name: "Members" }],
        },
        {
          key: "ppt",
          name: "PPT Suite",
          description: "stale catalog copy",
          pricePerMemberPerTenure: { toNumber: () => 30 },
          subFeatures: [{ name: "Seating Arrangement" }, { name: "Layouts" }],
        },
      ]),
    },
  },
}));

import { ModuleShowcase } from "./ModuleShowcase";

const TL_COPY =
  "Weekly red, amber, and green scores for every member — attendance, referrals, one-to-ones, CEUs, and more — so your leadership team knows who is thriving and who needs support.";
const PPT_COPY =
  "Auto-build your weekly meeting deck: seating charts, member profiles, recognition slides, and layouts your team can refine before Wednesday.";

describe("ModuleShowcase", () => {
  it("renders modules with marketing copy and sub-features from the database", async () => {
    const ui = await ModuleShowcase();
    render(ui);

    expect(screen.getByText("Traffic Light")).toBeInTheDocument();
    expect(screen.getByText("₹20.00")).toBeInTheDocument();
    expect(screen.getByText("Evolution")).toBeInTheDocument();
    expect(screen.getByText(TL_COPY)).toBeInTheDocument();

    expect(screen.getByText("PPT Suite")).toBeInTheDocument();
    expect(screen.getByText("Seating Arrangement")).toBeInTheDocument();
    expect(screen.getByText(PPT_COPY)).toBeInTheDocument();

    expect(screen.getByText(/two modules\. clear per-member pricing/i)).toBeInTheDocument();
    expect(screen.queryByText(/^Reports$/)).not.toBeInTheDocument();
  });

  it("does not throw and still renders when the modules query rejects", async () => {
    const { prisma } = await import("@/lib/prisma");
    vi.mocked(prisma.module.findMany).mockRejectedValueOnce(new Error("db down"));

    const ui = await ModuleShowcase();
    render(ui);
    expect(screen.queryByText(/^Reports$/)).not.toBeInTheDocument();
  });

  it("uses marketing defaults and fixes Scorring System typo", async () => {
    const { prisma } = await import("@/lib/prisma");
    vi.mocked(prisma.module.findMany).mockResolvedValueOnce([
      {
        key: "traffic-lights",
        name: "Traffic Lights",
        description: null,
        pricePerMemberPerTenure: { toNumber: () => 72 },
        subFeatures: [{ name: "Scorring System" }],
      },
      {
        key: "ppt",
        name: "Presentation Suite",
        description: null,
        pricePerMemberPerTenure: { toNumber: () => 150 },
        subFeatures: [],
      },
    ] as never);

    const ui = await ModuleShowcase();
    render(ui);

    expect(screen.getByText(TL_COPY)).toBeInTheDocument();
    expect(screen.getByText(PPT_COPY)).toBeInTheDocument();
    expect(screen.getByText("Scoring System")).toBeInTheDocument();
    expect(screen.queryByText("Scorring System")).not.toBeInTheDocument();
  });
});
