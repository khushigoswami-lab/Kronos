import { describe, it, expect, vi, afterEach } from "vitest";
import { sendWhatsAppTemplate, WHATSAPP_GRAPH_VERSION } from "../cloud-api";

describe("sendWhatsAppTemplate", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("posts the named template to the Graph API", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ messages: [{ id: "wamid.1" }] }),
    });

    const result = await sendWhatsAppTemplate({
      credentials: { phoneNumberId: "123", accessToken: "secret-token" },
      to: "+91 98765 43210",
      templateName: "bni_rsvp_invite",
      bodyParameters: ["Kronos", "2026-08-19"],
      fetchImpl,
    });

    expect(result).toEqual({ ok: true, messageId: "wamid.1" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`https://graph.facebook.com/${WHATSAPP_GRAPH_VERSION}/123/messages`);
    expect(init.headers).toMatchObject({
      Authorization: "Bearer secret-token",
      "Content-Type": "application/json",
    });
    const body = JSON.parse(init.body as string);
    expect(body.template.name).toBe("bni_rsvp_invite");
    expect(body.to).toBe("919876543210");
  });

  it("returns an error when Graph API rejects the send", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ error: { message: "Template name does not exist" } }),
    });

    const result = await sendWhatsAppTemplate({
      credentials: { phoneNumberId: "123", accessToken: "secret-token" },
      to: "919876543210",
      templateName: "bni_rsvp_invite",
      fetchImpl,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("Template name does not exist");
    }
  });
});
