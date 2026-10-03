import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { mockPrisma, mockAuth, mockSend, mockResolve, mockCreateNotification, mockMayAccess } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockPrisma: {
    chapter: { findUnique: vi.fn() },
    member: { findMany: vi.fn() },
    notification: { create: vi.fn() },
  },
  mockSend: vi.fn(),
  mockResolve: vi.fn(),
  mockCreateNotification: vi.fn(),
  mockMayAccess: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/chapter-api-access", () => ({ userMayAccessChapterRoute: mockMayAccess }));
vi.mock("@/lib/whatsapp/cloud-api", () => ({
  sendWhatsAppTemplate: mockSend,
  WHATSAPP_TEMPLATE_RSVP: "bni_rsvp_invite",
}));
vi.mock("@/lib/whatsapp/credentials", () => ({
  resolveWhatsAppCredentials: mockResolve,
}));
vi.mock("@/lib/notifications/create-notification", () => ({
  createNotification: mockCreateNotification,
}));

import { POST } from "../route";

describe("POST rsvp-invite", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMayAccess.mockResolvedValue(true);
    mockAuth.mockResolvedValue({
      user: { id: "u1", role: "CHAPTER_ADMIN", chapterId: "ch-1" },
    });
    mockPrisma.chapter.findUnique.mockResolvedValue({
      name: "Kronos",
      slug: "kronos",
      whatsappPhoneNumberId: "123",
      whatsappTokenCiphertext: "enc",
      whatsappTokenIv: "iv",
    });
    mockPrisma.member.findMany.mockResolvedValue([
      { phone: "919876543210", profile: { phoneNumber: null } },
    ]);
    mockResolve.mockResolvedValue({ phoneNumberId: "123", accessToken: "secret-token" });
    mockSend.mockResolvedValue({ ok: true, messageId: "wamid.1" });
    mockCreateNotification.mockResolvedValue({});
  });

  it("sends the RSVP template via Graph API when credentials exist", async () => {
    const res = await POST(
      new NextRequest("http://localhost/api/chapters/ch-1/whatsapp/rsvp-invite", {
        method: "POST",
        body: JSON.stringify({ meetingDate: "2026-08-19" }),
      }),
      { params: Promise.resolve({ chapterId: "ch-1" }) },
    );
    expect(res.status).toBe(200);
    expect(mockSend).toHaveBeenCalledWith(
      expect.objectContaining({
        templateName: "bni_rsvp_invite",
        to: "919876543210",
      }),
    );
    expect(mockCreateNotification).toHaveBeenCalled();
  });

  it("returns wa.me fallback when Cloud API is not configured", async () => {
    mockResolve.mockResolvedValue(null);
    const res = await POST(
      new NextRequest("http://localhost/api/chapters/ch-1/whatsapp/rsvp-invite", {
        method: "POST",
        body: JSON.stringify({ meetingDate: "2026-08-19" }),
      }),
      { params: Promise.resolve({ chapterId: "ch-1" }) },
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.fallback).toBe("wa.me");
    expect(mockSend).not.toHaveBeenCalled();
  });
});
