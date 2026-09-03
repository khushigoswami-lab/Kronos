import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AttendanceWhatsAppModal } from "../AttendanceWhatsAppModal";

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

describe("AttendanceWhatsAppModal", () => {
  const sampleMembers = [
    {
      memberId: "m1",
      name: "John Doe",
      company: "Acme Inc",
      status: "ABSENT" as const,
      phone: "+91 98765 43210",
    },
    {
      memberId: "m2",
      name: "Jane Smith",
      company: "Beta Corp",
      status: "SUB" as const,
      phone: "+91 98765 43211",
    },
  ];

  it("renders trigger button and opens dialog", async () => {
    render(
      <AttendanceWhatsAppModal
        chapterId="ch-1"
        chapterName="Synergy Chapter"
        meetingDate="2026-09-03"
        members={sampleMembers}
      />
    );

    const trigger = screen.getByRole("button", { name: /whatsapp notice/i });
    expect(trigger).toBeInTheDocument();

    fireEvent.click(trigger);

    expect(screen.getByText("Send Attendance WhatsApp Notice")).toBeInTheDocument();
    expect(screen.getByText(/We missed having you at today's Synergy Chapter meeting/i)).toBeInTheDocument();
  });

  it("opens WhatsApp Web fallback when button is clicked", () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);

    render(
      <AttendanceWhatsAppModal
        chapterId="ch-1"
        chapterName="Synergy Chapter"
        meetingDate="2026-09-03"
        members={sampleMembers}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /whatsapp notice/i }));

    const webButton = screen.getByRole("button", { name: /open in whatsapp web/i });
    fireEvent.click(webButton);

    expect(openSpy).toHaveBeenCalledTimes(1);
    const calledUrl = openSpy.mock.calls[0][0] as string;
    expect(calledUrl).toContain("https://wa.me/919876543210?text=");

    openSpy.mockRestore();
  });
});
