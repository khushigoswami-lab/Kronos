import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import DemoViewer from "./DemoViewer";

describe("DemoViewer component", () => {
  it("renders Demo Video by default with add-on option for PDF", () => {
    render(<DemoViewer />);

    expect(screen.getByRole("button", { name: /Demo Video/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Setup Guide \(PDF\)/i })).toBeInTheDocument();
    expect(screen.getAllByText(/Download PDF/i).length).toBeGreaterThan(0);

    // Video is rendered in the DOM
    const video = document.querySelector("video");
    expect(video).toBeInTheDocument();
    expect(video?.getAttribute("src")).toBe("/videos/bni-chapter-setup-guide.mp4");
  });

  it("switches to the PDF guide when the PDF tab or callout button is clicked", () => {
    render(<DemoViewer />);

    const pdfTab = screen.getByRole("button", { name: /Setup Guide \(PDF\)/i });
    fireEvent.click(pdfTab);

    // PDF viewer object should now be present
    const pdfObject = document.querySelector("object");
    expect(pdfObject).toBeInTheDocument();
    expect(pdfObject?.getAttribute("data")).toContain("bni-chapter-setup-guide.pdf");

    // Return to video button works
    const returnButton = screen.getByRole("button", { name: /Return to Demo Video/i });
    fireEvent.click(returnButton);

    expect(document.querySelector("video")).toBeInTheDocument();
  });
});
