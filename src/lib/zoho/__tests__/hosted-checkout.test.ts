import { describe, expect, it } from "vitest";
import {
  buildHostedCheckoutUrl,
  buildHostedRedirectSignMessage,
} from "../hosted-checkout";

describe("hosted checkout helpers", () => {
  it("builds hosted checkout URL", () => {
    expect(buildHostedCheckoutUrl("abc-key")).toBe(
      "https://payments.zoho.in/hostedcheckout/abc-key",
    );
  });

  it("builds redirect sign message per Zoho docs example", () => {
    const message = buildHostedRedirectSignMessage({
      payments_session_id: "4000000106013",
      payment_session_status: "succeeded",
      payment_id: "4000000106034",
      payment_status: "succeeded",
      amount: "5.000",
      mandate_id: "",
      udf1: "customerid1234",
      udf2: "orderref5678",
      udf3: "productskuabc",
      udf4: "merchantrefxyz",
      udf5: "campaignsummer24",
    });
    expect(message).toBe(
      "4000000106013.succeeded.4000000106034.succeeded.5.000..customerid1234.orderref5678.productskuabc.merchantrefxyz.campaignsummer24",
    );
  });
});
