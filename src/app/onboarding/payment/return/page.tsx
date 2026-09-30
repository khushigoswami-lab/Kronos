"use client";

import { useEffect, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  paymentReturnPathForContext,
  safePaymentReturnPath,
} from "@/lib/billing/payment-return-path";
import { ZOHO_CARD_DECLINE_HINT } from "@/lib/billing/payment-decline-help";

function PaymentReturnContent() {
  const searchParams = useSearchParams();
  const isAddonCheckout = searchParams.get("udf3") === "addon";
  const [status, setStatus] = useState<"loading" | "success" | "error">("loading");
  const [message, setMessage] = useState("Confirming your payment…");
  const [redirectUrl, setRedirectUrl] = useState<string | null>(null);
  const [retryUrl, setRetryUrl] = useState("/onboarding/purchase");

  useEffect(() => {
    const outcome = searchParams.get("outcome");
    const paymentSessionStatus =
      searchParams.get("payment_session_status") || outcome || "";
    const paymentStatus = searchParams.get("payment_status") || "";
    const paymentId = searchParams.get("payment_id");
    const signature = searchParams.get("signature");
    const paymentsSessionId = searchParams.get("payments_session_id");
    const chapterId = searchParams.get("udf2") || searchParams.get("chapterId");
    const referenceId = searchParams.get("udf1") || searchParams.get("reference_id");
    const purchaseContext = searchParams.get("udf3");
    const chapterSlug = searchParams.get("udf5");
    const returnPath = safePaymentReturnPath(
      searchParams.get("udf4") ||
        (purchaseContext === "addon"
          ? paymentReturnPathForContext("addon", chapterSlug)
          : "/onboarding/purchase"),
    );
    setRetryUrl(returnPath);

    const failed =
      outcome === "failure" ||
      paymentSessionStatus === "failed" ||
      paymentStatus === "failed";

    if (failed) {
      setStatus("error");
      setMessage(
        `Payment was not completed. You can try again with UPI, net banking, or another India-issued card.\n\n${ZOHO_CARD_DECLINE_HINT}`,
      );
      return;
    }

    if (!paymentId || !signature || !paymentsSessionId || !chapterId || !referenceId) {
      setStatus("error");
      setMessage(
        "Payment result was incomplete. If money was debited, contact support with your order reference.",
      );
      return;
    }

    (async () => {
      try {
        const verifyRes = await fetch("/api/public/signup/verify", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            chapterId,
            moduleKeys: [],
            payment_id: paymentId,
            signature,
            payments_session_id: paymentsSessionId,
            reference_id: referenceId,
            payment_session_status: paymentSessionStatus || "succeeded",
            payment_status: paymentStatus || "succeeded",
            amount: searchParams.get("amount"),
            mandate_id: searchParams.get("mandate_id"),
            udf1: searchParams.get("udf1"),
            udf2: searchParams.get("udf2"),
            udf3: searchParams.get("udf3"),
            udf4: searchParams.get("udf4"),
            udf5: searchParams.get("udf5"),
          }),
        });

        const verifyData = await verifyRes.json();
        if (!verifyRes.ok || !verifyData.success) {
          throw new Error(verifyData.error || "Payment verification failed.");
        }

        const autoLogin = verifyData.data?.autoLogin;
        const isAddon = purchaseContext === "addon";
        const target = isAddon
          ? returnPath
          : autoLogin?.targetUrl ||
            (autoLogin?.chapterSlug ? `/${autoLogin.chapterSlug}` : "/onboarding/purchase");

        if (autoLogin?.email && autoLogin?.token) {
          const loginRes = await signIn("credentials", {
            email: autoLogin.email,
            autoLoginToken: autoLogin.token,
            redirect: false,
          });
          if (!loginRes?.error) {
            window.location.href = target;
            return;
          }
        }

        setRedirectUrl(target);
        setStatus("success");
        setMessage(
          isAddon
            ? "Payment successful. Your new modules are active."
            : "Payment successful. Your chapter modules are now active.",
        );
      } catch (err) {
        setStatus("error");
        setMessage(err instanceof Error ? err.message : "Payment verification failed.");
      }
    })();
  }, [searchParams]);

  return (
    <main className="min-h-screen flex items-center justify-center px-6 py-16 bg-background">
      <div className="max-w-md w-full text-center space-y-4">
        {status === "loading" && (
          <>
            <Loader2 className="h-10 w-10 animate-spin mx-auto text-primary" />
            <p className="text-muted-foreground text-sm whitespace-pre-line text-left">{message}</p>
          </>
        )}
        {status === "success" && (
          <>
            <CheckCircle2 className="h-10 w-10 mx-auto text-green-600" />
            <p className="font-medium">{message}</p>
            {redirectUrl && (
              <Button asChild>
                <Link href={redirectUrl}>
                  {isAddonCheckout ? "Back to billing" : "Continue to your chapter"}
                </Link>
              </Button>
            )}
          </>
        )}
        {status === "error" && (
          <>
            <AlertCircle className="h-10 w-10 mx-auto text-destructive" />
            <p className="text-muted-foreground text-sm whitespace-pre-line text-left">{message}</p>
            <div className="flex flex-col sm:flex-row gap-2 justify-center pt-2">
              <Button asChild variant="default">
                <Link href={retryUrl}>Try payment again</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/">Back to home</Link>
              </Button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}

export default function PaymentReturnPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen flex items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </main>
      }
    >
      <PaymentReturnContent />
    </Suspense>
  );
}
