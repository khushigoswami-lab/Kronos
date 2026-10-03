"use client";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { safePaymentReturnPath } from "@/lib/billing/payment-return-path";
function PaymentReturnContent() {
  const params = useSearchParams();
  const reference = params.get("udf1") ?? params.get("reference_id");
  const retryPath = safePaymentReturnPath(params.get("udf3") ?? params.get("udf4"));
  const [state, setState] = useState("Checking the existing payment…");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { update } = useSession();
  const cache = useQueryClient();
  useEffect(() => {
    if (!reference) { setState("Missing order reference. Open Billing or resume your signup."); return; }
    const controller = new AbortController();
    setBusy(true);
    fetch("/api/public/signup/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reference_id: reference }), signal: controller.signal }).then(async response => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Payment requires review");
      setState(result.success ? "Purchase confirmed. Sign in or return to Billing to use your modules." : result.data?.state === "SESSION_REVIEW" ? "The payment session needs operator reconciliation. Share this order reference with support; do not start another payment." : "Payment is pending. You can check this order again; no new charge is needed.");
      if (result.success) { await cache.invalidateQueries(); await update({}); }
    }).catch(error => { if (!controller.signal.aborted) setState(error.message); }).finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [reference, attempt, cache, update]);
  return <main className="mx-auto max-w-xl space-y-4 p-8"><h1 className="text-2xl font-semibold">Payment status</h1><p role="status">{state}</p><p>Order: {reference ?? "Unavailable"}</p><Button disabled={busy || !reference} onClick={() => setAttempt(value => value + 1)}>Check existing payment</Button><a className="block underline" href={retryPath}>Return to purchase</a><Link className="block underline" href="/login">Sign in</Link></main>;
}
export default function PaymentReturnPage() { return <Suspense fallback={<p>Loading payment…</p>}><PaymentReturnContent /></Suspense>; }
