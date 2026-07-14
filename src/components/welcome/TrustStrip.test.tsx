import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { TrustStrip } from "./TrustStrip";

describe("TrustStrip", () => {
  it("describes the product generically and cites three modules", () => {
    render(<TrustStrip />);
    expect(
      screen.getByText(
        "TechnoDoc Solutions built this to run real BNI chapter meetings — not as a generic template.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Proven every meeting")).toBeInTheDocument();
    expect(
      screen.getByText(
        "The same weekly scoring shown above runs live, week after week, for a real BNI chapter in Ahmedabad.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Three modules, priced individually per member. Start with one, add more as your chapter grows.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Kronos/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Wednesday/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Seven modules/)).not.toBeInTheDocument();
  });
});
