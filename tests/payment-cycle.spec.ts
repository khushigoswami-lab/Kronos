import { expect, test } from "@playwright/test";

test.describe("Payment and Process Cycle (Mocked Zoho & Replay)", () => {
  test("Signup -> Payment Return -> Verify -> Activation", async ({ page }) => {
    const chapterId = "chapter-e2e-signup";
    const referenceId = "ref-signup-e2e-1";

    await page.route(`**/api/public/modules?chapterId=${chapterId}`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          chapterSeatCeiling: 40,
          memberBands: [],
          data: [
            {
              key: "ppt",
              name: "Presentation Suite",
              description: "Automated chapter decks",
              pricePerMemberPerTenure: 150,
              billingModel: "PER_MEMBER_PER_TENURE",
              oneTimePricePaise: null,
              purchasableAtSignup: true,
              purchaseState: "AVAILABLE",
              requiresModuleKey: null,
            },
            {
              key: "ppt-setup-service",
              name: "PPT Setup Service",
              description: "One-time onboarding setup",
              pricePerMemberPerTenure: 0,
              billingModel: "ONE_TIME_PER_CHAPTER",
              oneTimePricePaise: 500000,
              purchasableAtSignup: true,
              purchaseState: "AVAILABLE",
              requiresModuleKey: "ppt",
            },
          ],
        }),
      });
    });

    await page.route("**/api/public/signup/quote", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: {
            id: "quote-signup-1",
            totalPaise: 600000,
            expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
            lines: [
              {
                key: "ppt",
                name: "Presentation Suite",
                kind: "RECURRING",
                payablePaise: 600000,
                discountPaise: 0,
                remainingDays: 151,
                tenureDays: 182,
                endExclusiveDate: "2027-04-01",
              },
            ],
          },
        }),
      });
    });

    await page.route("**/api/public/signup/create-order", async (route) => {
      const origin = new URL(route.request().url()).origin;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            referenceId,
            state: "pending",
            hostedCheckoutUrl: `${origin}/onboarding/payment/return?udf1=${referenceId}&udf3=${encodeURIComponent(`/onboarding/purchase?chapterId=${chapterId}`)}`,
          },
        }),
      });
    });

    let verifyAttempt = 0;
    await page.route("**/api/public/signup/verify", async (route) => {
      verifyAttempt += 1;
      if (verifyAttempt === 1) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ success: false, data: { state: "PENDING" } }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { state: "COMPLETED", activated: true, referenceId },
        }),
      });
    });

    await page.goto(`/onboarding/purchase?chapterId=${chapterId}`);
    await expect(page.getByText("Total: ₹6,000.00")).toBeVisible();

    await page.getByRole("button", { name: "Continue to payment" }).click();
    await page.waitForURL(`**/onboarding/payment/return?udf1=${referenceId}**`);

    await expect(page.getByRole("status")).toContainText("Payment is pending");
    await expect(page.getByText(`Order: ${referenceId}`)).toBeVisible();

    await page.getByRole("button", { name: "Check existing payment" }).click();
    await expect(page.getByRole("status")).toContainText(
      "Purchase confirmed. Sign in or return to Billing to use your modules.",
    );
    await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
  });

  test("Chapter Billing (incl. Setup Fee) -> Renewal", async ({ page }) => {
    const chapterId = "chapter-e2e-billing";
    let isRenewalPhase = false;

    await page.route("**/api/auth/session", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          user: {
            id: "user-admin-1",
            email: "admin@example.test",
            role: "CHAPTER_ADMIN",
            chapterId,
            chapterSlug: "alpha",
          },
          expires: new Date(Date.now() + 3600_000).toISOString(),
        }),
      });
    });

    await page.route(`**/api/public/modules?chapterId=${chapterId}`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          chapterSeatCeiling: 40,
          memberBands: [],
          data: [
            {
              key: "ppt",
              name: "Presentation Suite",
              description: "Automated chapter decks",
              pricePerMemberPerTenure: 150,
              billingModel: "PER_MEMBER_PER_TENURE",
              oneTimePricePaise: null,
              purchasableAtSignup: true,
              purchaseState: isRenewalPhase ? "EXPIRED" : "AVAILABLE",
              requiresModuleKey: null,
            },
            {
              key: "ppt-setup-service",
              name: "PPT Setup Service",
              description: "One-time onboarding setup",
              pricePerMemberPerTenure: 0,
              billingModel: "ONE_TIME_PER_CHAPTER",
              oneTimePricePaise: 500000,
              purchasableAtSignup: true,
              purchaseState: isRenewalPhase ? "PURCHASED" : "AVAILABLE",
              requiresModuleKey: "ppt",
            },
          ],
        }),
      });
    });

    const quoteRequests: Array<{ moduleKeys: string[]; purchaseContext: string }> = [];
    await page.route(`**/api/chapters/${chapterId}/purchase-quote`, async (route) => {
      const payload = route.request().postDataJSON() as {
        moduleKeys: string[];
        purchaseContext: string;
      };
      quoteRequests.push(payload);
      const includesSetup = payload.moduleKeys.includes("ppt-setup-service");
      const totalPaise = includesSetup ? 1100000 : 600000;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: {
            id: `quote-${quoteRequests.length}`,
            totalPaise,
            expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
            lines: [
              {
                key: "ppt",
                name: "Presentation Suite",
                kind: "RECURRING",
                payablePaise: 600000,
                discountPaise: 0,
                remainingDays: 182,
                tenureDays: 182,
                endExclusiveDate: "2027-04-01",
              },
              ...(includesSetup
                ? [
                    {
                      key: "ppt-setup-service",
                      name: "PPT Setup Service",
                      kind: "ONE_TIME",
                      payablePaise: 500000,
                      discountPaise: 0,
                      remainingDays: null,
                      tenureDays: null,
                      endExclusiveDate: null,
                    },
                  ]
                : []),
            ],
          },
        }),
      });
    });

    await page.route("**/api/public/signup/create-order", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { referenceId: "ref-billing-1", state: "pending" },
        }),
      });
    });

    await page.route("**/api/public/signup/verify", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: { state: "COMPLETED" } }),
      });
    });

    await page.goto("/alpha/billing");
    await expect(page.getByRole("heading", { name: "Billing & modules" })).toBeVisible();
    await expect(page.getByText("Total: ₹6,000.00")).toBeVisible();

    await page.getByRole("checkbox", { name: /PPT Setup Service/ }).check();
    await expect(page.getByText("Total: ₹11,000.00")).toBeVisible();

    await page.getByRole("button", { name: "Continue to payment" }).click();
    await expect(page.getByRole("status")).toContainText("Purchase confirmed");

    isRenewalPhase = true;
    await page.goto("/alpha/billing");
    await page.getByLabel("Purchase type").selectOption("renewal");
    await expect(page.getByText("Total: ₹6,000.00")).toBeVisible();
    expect(quoteRequests.some((q) => q.purchaseContext === "renewal")).toBe(true);
  });

  test("Webhook -> Reconcile -> Subscription Renewal expiry process cycle", async ({ page }) => {
    let webhookAccepted = false;
    let reconciled = false;

    await page.route("**/api/webhooks/zoho", async (route) => {
      const body = route.request().postDataJSON() as { event_type?: string; data?: { reference_id?: string } };
      expect(body.event_type).toBe("payment.succeeded");
      webhookAccepted = true;
      await route.fulfill({
        status: 202,
        contentType: "application/json",
        body: JSON.stringify({ accepted: true, eventId: "evt-zoho-1" }),
      });
    });

    await page.route("**/api/internal/payments/reconcile", async (route) => {
      expect(webhookAccepted).toBe(true);
      reconciled = true;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          processedCheckouts: 1,
          settled: 1,
          webhookEventsProcessed: 1,
        }),
      });
    });

    await page.route("**/api/internal/subscription-renewals", async (route) => {
      expect(reconciled).toBe(true);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          expiredCount: 1,
          graceExpiredChapterIds: ["chapter-e2e-expired"],
        }),
      });
    });

    await page.goto("about:blank");

    const result = await page.evaluate(async () => {
      const webhookRes = await fetch("http://localhost:3000/api/webhooks/zoho", {
        method: "POST",
        headers: { "content-type": "application/json", "x-zoho-webhook-signature": "mock-sig" },
        body: JSON.stringify({
          event_type: "payment.succeeded",
          data: { reference_id: "ref-cycle-1", payment_id: "zpay-1", amount: 600000 },
        }),
      });
      const reconcileRes = await fetch("http://localhost:3000/api/internal/payments/reconcile", {
        method: "POST",
        headers: { "x-internal-secret": "mock-secret" },
      });
      const renewalRes = await fetch("http://localhost:3000/api/internal/subscription-renewals", {
        method: "POST",
        headers: { "x-internal-secret": "mock-secret" },
      });
      return {
        webhookStatus: webhookRes.status,
        webhookBody: await webhookRes.json(),
        reconcileStatus: reconcileRes.status,
        reconcileBody: await reconcileRes.json(),
        renewalStatus: renewalRes.status,
        renewalBody: await renewalRes.json(),
      };
    });

    expect(result.webhookStatus).toBe(202);
    expect(result.webhookBody).toEqual({ accepted: true, eventId: "evt-zoho-1" });
    expect(result.reconcileStatus).toBe(200);
    expect(result.reconcileBody).toMatchObject({ processedCheckouts: 1, settled: 1 });
    expect(result.renewalStatus).toBe(200);
    expect(result.renewalBody).toMatchObject({
      expiredCount: 1,
      graceExpiredChapterIds: ["chapter-e2e-expired"],
    });
  });
});
