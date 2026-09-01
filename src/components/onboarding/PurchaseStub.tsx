"use client";
import { Label } from "@/components/ui/label";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, CheckCircle2, PartyPopper, Check, FileText } from "lucide-react";
import Script from "next/script";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";

interface ModuleRow {
  key: string;
  name: string;
  description: string | null;
  pricePerMemberPerTenure: number;
  currency: string;
  subFeatures: string[];
}

type Status = "idle" | "activating" | "done" | "error";

declare global {
  interface Window {
    ZPayments: any;
  }
}

export function PurchaseStub() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const chapterId = searchParams.get("chapterId");

  const [modules, setModules] = useState<ModuleRow[]>([]);
  const [modulesLoaded, setModulesLoaded] = useState(false);
  const [chapterSeatCeiling, setChapterSeatCeiling] = useState<number | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<Status>("idle");
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activatedModules, setActivatedModules] = useState<string[]>([]);
  const confirmationHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const query = chapterId ? `?chapterId=${encodeURIComponent(chapterId)}` : "";
    fetch(`/api/public/modules${query}`)
      .then((res) => res.json())
      .then((body) => {
        setModules(body.data ?? []);
        setChapterSeatCeiling(body.chapterSeatCeiling ?? null);
      })
      .catch(() => setModules([]))
      .finally(() => setModulesLoaded(true));
  }, [chapterId]);

  useEffect(() => {
    if (status === "done") {
      confirmationHeadingRef.current?.focus();
    }
  }, [status]);

  function toggleModule(key: string) {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  async function handleActivate(overrideKeys?: string[]) {
    if (!chapterId) return;
    const moduleKeys = overrideKeys ?? Array.from(selectedKeys);
    
    setStatus("activating");
    setStatusMessage("Creating order…");
    setErrorMessage(null);
    
    try {
      // 1. Create Zoho Payment Session
      const response = await fetch("/api/public/signup/create-order", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chapterId, moduleKeys }),
      });
      
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || "Failed to create order.");
      }
      
      const { data } = await response.json();

      // 2. Bypass if total was 0
      if (data.bypassPayment) {
        setStatusMessage("Activating account…");
        const verifyRes = await fetch("/api/public/signup/verify", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chapterId, moduleKeys, bypassPayment: true }),
        });
        if (!verifyRes.ok) throw new Error("Failed to activate.");
        const verifyBody = await verifyRes.json();
        setActivatedModules(verifyBody.data?.subscribedModules ?? []);
        setStatus("done");
        setStatusMessage("Account activated");
        return;
      }

      // 3. Open Zoho Payments Checkout
      if (!window.ZPayments) {
        throw new Error("Zoho Payments script not loaded");
      }

      const zpay = new window.ZPayments({
        account_id: process.env.NEXT_PUBLIC_ZOHO_ACCOUNT_ID || "",
        mode: "test" // Change to "live" in production
      });

      zpay.checkout({
        payment_session_id: data.payment_session_id,
        onSuccess: async function (response: any) {
          setStatusMessage("Verifying payment…");
          try {
            const verifyRes = await fetch("/api/public/signup/verify", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                chapterId,
                moduleKeys,
                bypassPayment: false,
                zoho_payment_session_id: data.payment_session_id,
              }),
            });
            if (!verifyRes.ok) throw new Error("Payment verification failed");
            const verifyBody = await verifyRes.json();
            setActivatedModules(verifyBody.data?.subscribedModules ?? []);
            setStatus("done");
            setStatusMessage("Payment successful! Account activated.");
          } catch (err: any) {
            setStatus("error");
            setErrorMessage(err.message || "Payment verification failed.");
          }
        },
        onError: function (error: any) {
          setStatus("error");
          setErrorMessage(error.message || "Payment failed. Please try again.");
        },
        onClose: function () {
          setStatus("idle");
        }
      });

    } catch (err: any) {
      setStatus("error");
      setStatusMessage("");
      setErrorMessage(err.message || "Something went wrong. Please try again.");
    }
  }

  if (!chapterId) {
    return (
      <Card className="mx-auto w-full max-w-lg">
        <CardHeader>
          <CardTitle className="text-2xl">We couldn't find your signup</CardTitle>
          <CardDescription>
            This link is missing some information. Please start the signup process again.
          </CardDescription>
        </CardHeader>
        <CardFooter>
          <Button asChild>
            <a href="/signup">Back to signup</a>
          </Button>
        </CardFooter>
      </Card>
    );
  }

  if (status === "done") {
    return (
      <Card className="mx-auto w-full max-w-lg">
        <CardHeader>
          <div className="flex items-center gap-2 text-status-success-text">
            <PartyPopper className="h-5 w-5" aria-hidden="true" />
            <CardTitle tabIndex={-1} ref={confirmationHeadingRef} className="text-2xl outline-none">
              Account activated
            </CardTitle>
          </div>
          <CardDescription>
            {activatedModules.length > 0
              ? `Your chapter is ready with ${activatedModules.length} module${
                  activatedModules.length === 1 ? "" : "s"
                } added. Log in with the email and password you just created.`
              : "Your chapter is ready. Log in with the email and password you just created."}
          </CardDescription>
        </CardHeader>
        <CardFooter>
          <Button onClick={() => router.push("/login?from=setup")}>Setup My Site</Button>
        </CardFooter>
      </Card>
    );
  }

  const seatCount = chapterSeatCeiling ?? 0;
  const lineItems = modules
    .filter((m) => selectedKeys.has(m.key))
    .map((m) => ({
      ...m,
      totalCost: m.pricePerMemberPerTenure * seatCount,
    }));
  const grandTotal = lineItems.reduce((acc, it) => acc + it.totalCost, 0);

  return (
    <>
      <Script src="https://static.zohocdn.com/zpay/zpay-js/v1/zpayments.js" strategy="lazyOnload" />
      <Card className="mx-auto w-full max-w-2xl">
        <CardHeader>
          <CardTitle className="text-2xl">Choose your modules</CardTitle>
          <CardDescription>
            Select the tools you want to activate for your chapter.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-6">
          {!modulesLoaded ? (
            <div className="flex items-center justify-center p-8 text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : modules.length === 0 ? (
            <div className="rounded-md border p-4 text-center text-sm text-muted-foreground">
              No modules available to purchase.
            </div>
          ) : (
            <div className="grid gap-4">
              {modules.map((mod) => (
                <div
                  key={mod.key}
                  className="flex items-start gap-4 rounded-lg border p-4 transition-colors hover:bg-muted/50"
                >
                  <Checkbox
                    id={`module-${mod.key}`}
                    checked={selectedKeys.has(mod.key)}
                    onCheckedChange={() => toggleModule(mod.key)}
                    className="mt-1"
                  />
                  <div className="flex-1 space-y-1">
                    <Label
                      htmlFor={`module-${mod.key}`}
                      className="text-base font-semibold cursor-pointer"
                    >
                      {mod.name}
                    </Label>
                    {mod.description && (
                      <p className="text-sm text-muted-foreground">{mod.description}</p>
                    )}
                    {mod.subFeatures.length > 0 && (
                      <ul className="mt-2 space-y-1">
                        {mod.subFeatures.map((f, i) => (
                          <li key={i} className="flex items-start gap-2 text-sm text-muted-foreground">
                            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-success-text" />
                            <span>{f}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="font-semibold text-lg">
                      {formatCurrency(mod.pricePerMemberPerTenure * seatCount, mod.currency)}
                    </div>
                    <div className="text-xs text-muted-foreground mt-1">
                      {formatCurrency(mod.pricePerMemberPerTenure, mod.currency)} / member <br />
                      for {seatCount} seats
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {lineItems.length > 0 && (
            <div className="rounded-lg bg-muted/30 p-4 space-y-3">
              <h4 className="font-semibold text-sm uppercase text-muted-foreground">Order Summary</h4>
              <div className="space-y-2">
                {lineItems.map((it) => (
                  <div key={it.key} className="flex justify-between text-sm">
                    <span>{it.name}</span>
                    <span>{formatCurrency(it.totalCost, it.currency)}</span>
                  </div>
                ))}
              </div>
              <div className="border-t pt-2 mt-2 flex justify-between font-semibold text-lg">
                <span>Total due today</span>
                <span>{formatCurrency(grandTotal, lineItems[0]?.currency ?? "INR")}</span>
              </div>
            </div>
          )}

          {status === "error" && errorMessage && (
            <div className="rounded-md bg-status-error-bg px-4 py-3 text-sm text-status-error-text">
              {errorMessage}
            </div>
          )}

          <div className="rounded-lg border border-border/80 bg-muted/30 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-foreground font-semibold text-sm">
              <FileText className="h-4 w-4 text-primary" />
              <span>Terms &amp; Conditions</span>
            </div>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              <li className="flex items-start gap-2">
                <span className="text-primary font-bold">•</span>
                <span><strong>Training Included:</strong> Complete operational training is provided for chapter administrators and leadership team.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-primary font-bold">•</span>
                <span><strong>Initial Setup:</strong> Dedicated setup assistance will incur an initial setup fee.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-primary font-bold">•</span>
                <span><strong>Meeting Setup Support:</strong> Live meeting setup support will be additionally charged at ₹3,000.</span>
              </li>
            </ul>
          </div>
        </CardContent>

        <CardFooter className="flex flex-col gap-4">
          <Button
            className="w-full h-12 text-lg"
            disabled={!modulesLoaded || status === "activating"}
            onClick={() => handleActivate()}
          >
            {status === "activating" && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}
            {statusMessage || (selectedKeys.size > 0 ? "Proceed to Payment" : "Skip & Continue")}
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            You can always add or remove modules later from your Chapter Settings.
          </p>
        </CardFooter>
      </Card>
    </>
  );
}
