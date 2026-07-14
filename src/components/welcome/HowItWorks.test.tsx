import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { HowItWorks } from "./HowItWorks";

describe("HowItWorks", () => {
  it("describes the week generically, without Kronos or Wednesday", () => {
    render(<HowItWorks />);
    expect(
      screen.getByText(
        "From pre-meeting prep to post-meeting wrap-up, this carries your chapter through every step.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Kronos/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Wednesday/)).not.toBeInTheDocument();
  });
});
