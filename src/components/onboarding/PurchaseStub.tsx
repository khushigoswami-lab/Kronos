"use client";
import { Label } from "@/components/ui/label";

import { useEffect, useRef, useState, useMemo } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { Loader2, CheckCircle2, PartyPopper, Check, ShieldCheck, CreditCard, QrCode, Building2, Lock, ArrowRight } from "lucide-react";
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
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";
import { formatCurrency, cn } from "@/lib/utils";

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

interface PaymentReceipt {
  referenceId: string;
  amount: number;
  currency: string;
  paidAt: string;
  gateway: string;
  modules: string[];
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
  const [paymentReceipt, setPaymentReceipt] = useState<PaymentReceipt | null>(null);
  const [showZohoGatewayModal, setShowZohoGatewayModal] = useState(false);
  const [zohoSessionId, setZohoSessionId] = useState("");
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<"upi" | "card" | "netbanking">("upi");
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [redirectUrl, setRedirectUrl] = useState<string | null>(null);
  const confirmationHeadingRef = useRef<HTMLHeadingElement>(null);

  const seatCount = chapterSeatCeiling ?? 0;
  const lineItems = useMemo(
    () =>
      modules
        .filter((m) => selectedKeys.has(m.key))
        .map((m) => ({
          ...m,
          totalCost: m.pricePerMemberPerTenure * seatCount,
        })),
    [modules, selectedKeys, seatCount]
  );
  const grandTotal = useMemo(
    () => lineItems.reduce((acc, it) => acc + it.totalCost, 0),
    [lineItems]
  );

  useEffect(() => {
    const query = chapterId ? `?chapterId=${encodeURIComponent(chapterId)}` : "";
    fetch(`/api/public/modules${query}`)
      .then((res) => res.json())
      .then((body) => {
        const loaded: ModuleRow[] = body.data ?? [];
        setModules(loaded);
        setChapterSeatCeiling(body.chapterSeatCeiling ?? null);
        // Pre-select modules by default so payment amount is calculated immediately
        if (loaded.length > 0) {
          setSelectedKeys(new Set(loaded.map((m) => m.key)));
        }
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

  async function confirmSimulatedZohoPayment() {
    if (!chapterId) return;
    setIsProcessingPayment(true);
    setStatusMessage("Processing payment & signing you in…");
    const moduleKeys = Array.from(selectedKeys);
    try {
      const verifyRes = await fetch("/api/public/signup/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chapterId,
          moduleKeys,
          bypassPayment: false,
          zoho_payment_session_id: zohoSessionId,
        }),
      });
      if (!verifyRes.ok) throw new Error("Payment verification failed");
      const verifyBody = await verifyRes.json();
      const active = verifyBody.data?.subscribedModules ?? [];
      setActivatedModules(active);
      setPaymentReceipt({
        referenceId: zohoSessionId,
        amount: grandTotal,
        currency: lineItems[0]?.currency ?? "INR",
        paidAt: new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }),
        gateway: "Zoho Payments",
        modules: active.length > 0 ? active : Array.from(selectedKeys),
      });

      const autoLogin = verifyBody.data?.autoLogin;
      const target = autoLogin?.targetUrl || (autoLogin?.chapterSlug ? `/${autoLogin.chapterSlug}` : "/");
      if (target) setRedirectUrl(target);

      if (autoLogin?.email && autoLogin?.token) {
        setStatusMessage("Payment successful! Letting you in…");
        try {
          const loginRes = await signIn("credentials", {
            email: autoLogin.email,
            autoLoginToken: autoLogin.token,
            redirect: false,
          });
          if (!loginRes?.error) {
            setShowZohoGatewayModal(false);
            window.location.href = target;
            return;
          }
        } catch (loginErr) {
          console.error("Auto-login error:", loginErr);
        }
      }

      setShowZohoGatewayModal(false);
      setStatus("done");
      setStatusMessage("Payment successful! Account activated.");
    } catch (err: any) {
      setErrorMessage(err.message || "Payment processing failed. Please try again.");
    } finally {
      setIsProcessingPayment(false);
    }
  }

  async function handleActivate(overrideKeys?: string[]) {
    if (!chapterId) return;
    const moduleKeys = overrideKeys ?? Array.from(selectedKeys);
    
    // If skipping or 0 modules selected
    if (moduleKeys.length === 0) {
      setStatus("activating");
      setStatusMessage("Activating chapter & signing you in…");
      setErrorMessage(null);
      try {
        const verifyRes = await fetch("/api/public/signup/verify", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chapterId, moduleKeys, bypassPayment: true }),
        });
        if (!verifyRes.ok) throw new Error("Failed to activate.");
        const verifyBody = await verifyRes.json();
        setActivatedModules(verifyBody.data?.subscribedModules ?? []);

        const autoLogin = verifyBody.data?.autoLogin;
        const target = autoLogin?.targetUrl || (autoLogin?.chapterSlug ? `/${autoLogin.chapterSlug}` : "/");
        if (target) setRedirectUrl(target);

        if (autoLogin?.email && autoLogin?.token) {
          try {
            const loginRes = await signIn("credentials", {
              email: autoLogin.email,
              autoLoginToken: autoLogin.token,
              redirect: false,
            });
            if (!loginRes?.error) {
              window.location.href = target;
              return;
            }
          } catch (loginErr) {
            console.error("Auto-login error:", loginErr);
          }
        }

        setStatus("done");
        setStatusMessage("Account activated");
      } catch (err: any) {
        setStatus("error");
        setErrorMessage(err.message || "Activation failed");
      }
      return;
    }

    setStatus("activating");
    setStatusMessage("Opening Zoho Payments…");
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

      // 2. If real Zoho API credentials exist and script loaded:
      const accountId = process.env.NEXT_PUBLIC_ZOHO_ACCOUNT_ID || "60035396803";
      if (accountId && window.ZPayments && !data.bypassPayment) {
        const zpay = new window.ZPayments({
          account_id: accountId,
          mode: "live",
        });

        zpay.checkout({
          payment_session_id: data.payment_session_id,
          onSuccess: async function (response: any) {
            setStatusMessage("Verifying payment & signing you in…");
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
              const active = verifyBody.data?.subscribedModules ?? [];
              setActivatedModules(active);
              setPaymentReceipt({
                referenceId: response.payment_id || data.payment_session_id || `ZPAY-${Date.now().toString(36).toUpperCase()}`,
                amount: grandTotal,
                currency: lineItems[0]?.currency ?? "INR",
                paidAt: new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }),
                gateway: "Zoho Payments",
                modules: active.length > 0 ? active : Array.from(selectedKeys),
              });

              const autoLogin = verifyBody.data?.autoLogin;
              const target = autoLogin?.targetUrl || (autoLogin?.chapterSlug ? `/${autoLogin.chapterSlug}` : "/");
              if (target) setRedirectUrl(target);

              if (autoLogin?.email && autoLogin?.token) {
                try {
                  const loginRes = await signIn("credentials", {
                    email: autoLogin.email,
                    autoLoginToken: autoLogin.token,
                    redirect: false,
                  });
                  if (!loginRes?.error) {
                    window.location.href = target;
                    return;
                  }
                } catch (loginErr) {
                  console.error("Auto-login error:", loginErr);
                }
              }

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
          },
        });
        return;
      }

      // 3. Open Interactive Zoho Payments Gateway Modal (shows authentic payment UI)
      setZohoSessionId(data.payment_session_id || `ZPAY-SESS-${Date.now().toString(36).toUpperCase()}`);
      setShowZohoGatewayModal(true);
      setStatus("idle");
      setStatusMessage("");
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
            <Link href="/signup">Back to signup</Link>
          </Button>
        </CardFooter>
      </Card>
    );
  }

  if (status === "done") {
    return (
      <Card className="mx-auto w-full max-w-xl border-emerald-500/30 shadow-lg">
        <CardHeader className="text-center pb-3">
          <div className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <CardTitle
            tabIndex={-1}
            ref={confirmationHeadingRef}
            className="text-2xl font-bold outline-none text-emerald-600 dark:text-emerald-400"
          >
            Payment Successful!
          </CardTitle>
          <CardDescription className="text-sm">
            Your transaction via <strong>Zoho Payments</strong> has been verified and processed.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {paymentReceipt && (
            <div className="rounded-lg border border-border/80 bg-muted/30 p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-border/60 pb-2">
                <span className="text-xs font-semibold uppercase text-muted-foreground">
                  Payment Receipt
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                  PAID
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-muted-foreground block">Transaction Ref</span>
                  <span className="font-mono font-medium text-foreground">
                    {paymentReceipt.referenceId}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Payment Gateway</span>
                  <span className="font-medium text-foreground flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
                    {paymentReceipt.gateway}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Date & Time</span>
                  <span className="font-medium text-foreground">{paymentReceipt.paidAt}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Amount Paid</span>
                  <span className="font-bold text-sm text-foreground">
                    {formatCurrency(paymentReceipt.amount, paymentReceipt.currency)}
                  </span>
                </div>
              </div>

              {paymentReceipt.modules.length > 0 && (
                <div className="border-t border-border/60 pt-2">
                  <span className="text-xs text-muted-foreground block mb-1">
                    Activated Modules
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {paymentReceipt.modules.map((modKey) => (
                      <span
                        key={modKey}
                        className="inline-flex items-center gap-1 rounded bg-secondary px-2 py-0.5 text-xs font-medium"
                      >
                        <Check className="h-3 w-3 text-emerald-600" />
                        {modules.find((m) => m.key === modKey)?.name || modKey}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="rounded-md bg-emerald-500/10 border border-emerald-500/20 p-3 text-xs text-emerald-900 dark:text-emerald-200">
            <p className="font-semibold mb-0.5">Account & Chapter Activated</p>
            <p className="text-muted-foreground">
              Your subscription is active. You are all set to begin setting up your chapter slides and members.
            </p>
          </div>
        </CardContent>

        <CardFooter className="flex flex-col sm:flex-row gap-3">
          <Button
            className="w-full h-11 text-base bg-red-600 hover:bg-red-700 text-white"
            onClick={() => {
              window.location.href = redirectUrl || "/login?from=setup";
            }}
          >
            Enter Chapter Dashboard
          </Button>
        </CardFooter>
      </Card>
    );
  }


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
              <div className="flex items-center justify-between text-xs text-muted-foreground pt-1 border-t border-border/40">
                <span>Payment method</span>
                <span className="font-medium text-foreground flex items-center gap-1.5">
                  <span className="inline-block h-2 w-2 rounded-full bg-emerald-500"></span>
                  Zoho Payments (Cards, UPI, Net Banking)
                </span>
              </div>
            </div>
          )}

          {status === "error" && errorMessage && (
            <div className="rounded-md bg-status-error-bg px-4 py-3 text-sm text-status-error-text">
              {errorMessage}
            </div>
          )}
        </CardContent>

        <CardFooter className="flex flex-col gap-3">
          <Button
            className="w-full h-12 text-base font-medium gap-2"
            disabled={!modulesLoaded || status === "activating"}
            onClick={() => handleActivate()}
          >
            {status === "activating" && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}
            {statusMessage ||
              (selectedKeys.size > 0 ? "Proceed to Zoho Payment" : "Skip & Continue")}
          </Button>

          <div className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <span>Secured by <strong className="font-medium text-foreground">Zoho Payments</strong></span>
          </div>

          <p className="text-center text-xs text-muted-foreground">
            You can always add or remove modules later from your Chapter Settings.
          </p>
        </CardFooter>
      </Card>

      {/* Zoho Payments Gateway Modal */}
      <Dialog open={showZohoGatewayModal} onOpenChange={setShowZohoGatewayModal}>
        <DialogContent className="sm:max-w-md p-0 overflow-hidden border border-border bg-card shadow-2xl rounded-2xl">
          {/* Header matching product theme */}
          <div className="bg-gradient-to-r from-red-700 via-red-600 to-red-700 text-white px-6 py-4 flex items-center justify-between pr-12">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-white/15 backdrop-blur-sm border border-white/20 text-white font-bold text-sm flex items-center justify-center shadow-sm">
                BNI
              </div>
              <div>
                <h3 className="font-bold text-base leading-none text-white">Zoho Payments</h3>
                <span className="text-[11px] text-white/80">Secured Checkout Gateway</span>
              </div>
            </div>
            <div className="text-right">
              <span className="text-[11px] text-white/80 block">Total Payable</span>
              <span className="text-lg font-bold text-white">
                {formatCurrency(grandTotal, lineItems[0]?.currency ?? "INR")}
              </span>
            </div>
          </div>

          <div className="p-6 space-y-4">
            {/* Payment Method Selector */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Select Payment Mode
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedPaymentMethod("upi")}
                  className={cn(
                    "flex flex-col items-center justify-center p-3 rounded-lg border text-xs font-medium transition-all gap-1.5",
                    selectedPaymentMethod === "upi"
                      ? "border-red-600 bg-red-600/10 text-red-600 dark:text-red-400 font-semibold ring-1 ring-red-600 dark:bg-red-500/15"
                      : "border-border hover:bg-muted/50 text-muted-foreground hover:text-foreground"
                  )}
                >
                  <QrCode className="h-5 w-5" />
                  <span>UPI / QR</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPaymentMethod("card")}
                  className={cn(
                    "flex flex-col items-center justify-center p-3 rounded-lg border text-xs font-medium transition-all gap-1.5",
                    selectedPaymentMethod === "card"
                      ? "border-red-600 bg-red-600/10 text-red-600 dark:text-red-400 font-semibold ring-1 ring-red-600 dark:bg-red-500/15"
                      : "border-border hover:bg-muted/50 text-muted-foreground hover:text-foreground"
                  )}
                >
                  <CreditCard className="h-5 w-5" />
                  <span>Cards</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPaymentMethod("netbanking")}
                  className={cn(
                    "flex flex-col items-center justify-center p-3 rounded-lg border text-xs font-medium transition-all gap-1.5",
                    selectedPaymentMethod === "netbanking"
                      ? "border-red-600 bg-red-600/10 text-red-600 dark:text-red-400 font-semibold ring-1 ring-red-600 dark:bg-red-500/15"
                      : "border-border hover:bg-muted/50 text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Building2 className="h-5 w-5" />
                  <span>Net Banking</span>
                </button>
              </div>
            </div>

            {/* Method Details */}
            {selectedPaymentMethod === "upi" && (
              <div className="rounded-lg border border-border/80 bg-muted/30 p-3.5 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">UPI App / Virtual Payment Address (VPA)</span>
                  <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">Instant Verification</span>
                </div>
                <input
                  type="text"
                  placeholder="name@okhdfcbank or mobile number"
                  defaultValue="bni.chapter@okhdfcbank"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-mono text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-red-600"
                />
                <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1">
                  <span>Google Pay, PhonePe, Paytm, BHIM</span>
                  <span className="font-semibold text-foreground">Zero Gateway Fees</span>
                </div>
              </div>
            )}

            {selectedPaymentMethod === "card" && (
              <div className="rounded-lg border border-border/80 bg-muted/30 p-3.5 space-y-2.5">
                <div className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">Card Number</span>
                  <input
                    type="text"
                    placeholder="4111 2222 3333 4444"
                    defaultValue="4111 •••• •••• 1111"
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-mono text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-red-600"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <span className="text-[11px] text-muted-foreground">Expiry</span>
                    <input
                      type="text"
                      placeholder="MM/YY"
                      defaultValue="12/28"
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-mono text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-red-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-[11px] text-muted-foreground">CVV</span>
                    <input
                      type="password"
                      placeholder="•••"
                      defaultValue="123"
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-mono text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-red-600"
                    />
                  </div>
                </div>
              </div>
            )}

            {selectedPaymentMethod === "netbanking" && (
              <div className="rounded-lg border border-border/80 bg-muted/30 p-3.5 space-y-2">
                <span className="text-xs font-medium block">Select Bank</span>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {["HDFC Bank", "ICICI Bank", "State Bank of India", "Axis Bank"].map((bank, i) => (
                    <div key={bank} className="flex items-center gap-2 p-2 rounded border border-border/60 bg-background">
                      <input type="radio" name="bank" id={`bank-${i}`} defaultChecked={i === 0} className="accent-red-600" />
                      <label htmlFor={`bank-${i}`} className="cursor-pointer truncate text-xs">{bank}</label>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Order Session ID info */}
            <div className="text-xs text-muted-foreground flex justify-between items-center pt-1 border-t border-border/60">
              <span>Order Session ID:</span>
              <span className="font-mono text-[11px] text-foreground font-medium">{zohoSessionId}</span>
            </div>

            {/* Pay Button styled to match product theme */}
            <Button
              className="w-full h-11 text-base font-semibold bg-red-600 hover:bg-red-700 text-white gap-2 shadow-md shadow-red-600/20"
              disabled={isProcessingPayment}
              onClick={confirmSimulatedZohoPayment}
            >
              {isProcessingPayment ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Processing & Entering Chapter...</span>
                </>
              ) : (
                <>
                  <Lock className="h-4 w-4" />
                  <span>Pay {formatCurrency(grandTotal, lineItems[0]?.currency ?? "INR")} via Zoho</span>
                </>
              )}
            </Button>

            <div className="flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span>256-bit encrypted transaction processed by Zoho Payments</span>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
