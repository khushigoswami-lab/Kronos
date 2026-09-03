export const WHATSAPP_GRAPH_VERSION = "v21.0";
export const WHATSAPP_TEMPLATE_RSVP = "bni_rsvp_invite";
export const WHATSAPP_TEMPLATE_POST_MEETING = "bni_post_meeting_report";
export const WHATSAPP_TEMPLATE_ABSENCE_2 = "bni_absence_2";
export const WHATSAPP_TEMPLATE_ABSENCE_3 = "bni_absence_3";
export const WHATSAPP_TEMPLATE_SUBSTITUTE = "bni_substitute_arranged";

export interface WhatsAppCredentials {
  phoneNumberId: string;
  accessToken: string;
}

export function isWhatsAppCloudEnabled(): boolean {
  return process.env.WHATSAPP_CLOUD_ENABLED === "true";
}

export function normalizeWhatsAppTo(phone: string): string {
  return phone.replace(/\D/g, "");
}

export async function sendWhatsAppTemplate(opts: {
  credentials: WhatsAppCredentials;
  to: string;
  templateName: string;
  languageCode?: string;
  bodyParameters?: string[];
  fetchImpl?: typeof fetch;
}): Promise<{ ok: true; messageId: string } | { ok: false; error: string; status?: number }> {
  const to = normalizeWhatsAppTo(opts.to);
  if (!to) {
    return { ok: false, error: "Missing recipient phone" };
  }

  const fetchImpl = opts.fetchImpl ?? fetch;
  const url = `https://graph.facebook.com/${WHATSAPP_GRAPH_VERSION}/${opts.credentials.phoneNumberId}/messages`;
  const template: Record<string, unknown> = {
    name: opts.templateName,
    language: { code: opts.languageCode ?? "en" },
  };
  if (opts.bodyParameters && opts.bodyParameters.length > 0) {
    template.components = [
      {
        type: "body",
        parameters: opts.bodyParameters.map((text) => ({ type: "text", text })),
      },
    ];
  }

  const res = await fetchImpl(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${opts.credentials.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "template",
      template,
    }),
  });

  const json = (await res.json().catch(() => ({}))) as {
    messages?: Array<{ id?: string }>;
    error?: { message?: string };
  };

  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      error: json.error?.message ?? `WhatsApp send failed (${res.status})`,
    };
  }

  return { ok: true, messageId: json.messages?.[0]?.id ?? "" };
}

export async function sendWhatsAppTextMessage(opts: {
  credentials: WhatsAppCredentials;
  to: string;
  text: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: true; messageId: string } | { ok: false; error: string; status?: number }> {
  const to = normalizeWhatsAppTo(opts.to);
  if (!to) {
    return { ok: false, error: "Missing recipient phone" };
  }

  const fetchImpl = opts.fetchImpl ?? fetch;
  const url = `https://graph.facebook.com/${WHATSAPP_GRAPH_VERSION}/${opts.credentials.phoneNumberId}/messages`;

  const res = await fetchImpl(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${opts.credentials.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { preview_url: false, body: opts.text },
    }),
  });

  const json = (await res.json().catch(() => ({}))) as {
    messages?: Array<{ id?: string }>;
    error?: { message?: string };
  };

  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      error: json.error?.message ?? `WhatsApp send failed (${res.status})`,
    };
  }

  return { ok: true, messageId: json.messages?.[0]?.id ?? "" };
}
