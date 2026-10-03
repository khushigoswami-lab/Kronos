import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const save = vi.hoisted(() => vi.fn().mockResolvedValue({ id: "event" }));
vi.mock("@/lib/prisma", () => ({ prisma: { paymentWebhookEvent: { createMany: save } } }));
vi.mock("@/lib/billing/zoho-settlement", () => ({ configuredProvider: () => ({ environment: "sandbox" }) }));
import { POST } from "../route";
describe("durable webhook inbox", () => {
 beforeEach(() => { vi.clearAllMocks(); vi.stubEnv("ZOHO_WEBHOOK_SIGNING_KEY", "fixture-key"); });
 it("persists valid raw bytes before202 and rejects tampering before writes", async () => {
  const raw='{ "payment": {"payment_id":"p"}}'; const t=String(Date.now()); const v=createHmac("sha256","fixture-key").update(`${t}.${raw}`).digest("hex");
  const req=(body:string) => new NextRequest("https://app.test/api/webhooks/zoho", { method:"POST", body, headers:{"X-Zoho-Webhook-Signature":`t=${t},v=${v}`} });
  expect((await POST(req(raw))).status).toBe(202); expect(save).toHaveBeenCalledWith(expect.objectContaining({data:[expect.objectContaining({rawBody:Buffer.from(raw)})],skipDuplicates:true}));
  save.mockClear(); expect((await POST(req(raw.replace("{ ","{")))).status).toBe(401); expect(save).not.toHaveBeenCalled();
 });
});
