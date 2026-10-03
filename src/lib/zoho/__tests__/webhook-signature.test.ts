import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyWebhookSignature } from "../webhook-signature";
describe("raw Zoho webhook signature", () => {
  it("uses millisecond timestamp and exact bytes, rejecting stale/tampered/malformed headers", () => {
    const now = 1_791_000_000_000;
    const raw = '{ "payment": {"status":"succeeded"}}';
    const signature = createHmac("sha256", "fixture-key").update(`${now}.${raw}`).digest("hex");
    expect(verifyWebhookSignature(raw, `t=${now},v=${signature}`, "fixture-key", now)).toEqual({ valid: true });
    expect(verifyWebhookSignature(raw.replace("{ ", "{"), `t=${now},v=${signature}`, "fixture-key", now)).toEqual({ valid: false, status: 401 });
    expect(verifyWebhookSignature(raw, `t=${now},v=${signature}`, "fixture-key", now + 300001)).toEqual({ valid: false, status: 400 });
    expect(verifyWebhookSignature(raw, `t=no,v=${signature}`, "fixture-key", now)).toEqual({ valid: false, status: 400 });
  });
});
