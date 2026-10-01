"use client";

import { useEffect, useRef, useState, useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import {
  Loader2,
  CheckCircle2,
  Check,
  ShieldCheck,
  CreditCard,
  AlertCircle,
  Tag,
  X,
} from "lucide-react";
import Script from "next/script";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { evaluateVoucherFormula } from "@/lib/voucher-formula";
import {
  computeVoucherCartTotal,
  DEFAULT_TRIAL_APPLICABLE_MODULES,
  PPT_MODULE_KEY,
  type VoucherDiscountType,
} from "@/lib/voucher-pricing";
import { formatCurrency } from "@/lib/utils";
import { formatPaymentErrorForUser } from "@/lib/billing/payment-decline-help";
import { useZohoPayments, ZPAYMENTS_SDK_URL } from "@/hooks/useZohoPayments";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface ModuleRow {
  key: string;
  name: string;
  description: string | null;
  pricePerMemberPerTenure: number;
  currency: string;
  subFeatures: string[];
  purchasableAtSignup?: boolean;
}

type Status = "idle" | "activating" | "done" | "error";

interface PaymentReceipt {
  referenceId: string;
  paymentId?: string;
  amount: number;
  currency: string;
  paidAt: string;
  gateway: string;
  modules: string[];
}

interface PurchaseStubProps {
  /** signup = only purchasableAtSignup modules; addon = buy missing modules after login */
  purchaseContext?: "signup" | "addon";
  /** When set, overrides ?chapterId= from the URL (used by chapter Billing page). */
  chapterIdOverride?: string | null;
}

export function PurchaseStub({
  purchaseContext = "signup",
  chapterIdOverride = null,
}: PurchaseStubProps) {
  const searchParams = useSearchParams();
  const chapterId = chapterIdOverride || searchParams.get("chapterId");

  const { isLoaded: isSdkLoaded, loadError: sdkLoadError } = useZohoPayments();

  const [modules, setModules] = useState<ModuleRow[]>([]);
  const [lockedModules, setLockedModules] = useState<ModuleRow[]>([]);
  const [modulesLoaded, setModulesLoaded] = useState(false);
  const [chapterSeatCeiling, setChapterSeatCeiling] = useState<number | null>(null);
  const [seatUpgrade, setSeatUpgrade] = useState<{
    isOverflow: boolean;
    currentSeatCeiling: number;
    activeMemberCount: number;
    recommendedBandId: string;
    recommendedBandLabel: string;
    recommendedSeatCeiling: number;
    remainingSeats: number;
    monthsRemaining: number;
    tenureMonths: number;
    estimatedTotal: number;
    lineItems: Array<{ key: string; name: string; unitPrice: number; lineTotal: number }>;
  } | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<Status>("idle");
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activatedModules, setActivatedModules] = useState<string[]>([]);
  const [paymentReceipt, setPaymentReceipt] = useState<PaymentReceipt | null>(null);
  const [redirectUrl, setRedirectUrl] = useState<string | null>(null);
  const [usedTrialVoucher, setUsedTrialVoucher] = useState(false);
  const [voucherInput, setVoucherInput] = useState("");
  const [appliedVoucher, setAppliedVoucher] = useState<string | null>(null);
  const [voucherDetails, setVoucherDetails] = useState<{
    discountType: VoucherDiscountType;
    discountValue: number;
    description?: string | null;
    maxDiscountCap?: number | null;
    customFormula?: string | null;
    formulaTarget?: string | null;
    trialTenureMonths?: number | null;
    applicableModules?: string[] | null;
  } | null>(null);
  const [voucherError, setVoucherError] = useState<string | null>(null);
  const [voucherPptDialogOpen, setVoucherPptDialogOpen] = useState(false);
  const [pendingVoucher, setPendingVoucher] = useState<{
    code: string;
    details: NonNullable<typeof voucherDetails>;
    isTrial: boolean;
  } | null>(null);
  const confirmationHeadingRef = useRef<HTMLHeadingElement>(null);

  const isSeatUpgrade = Boolean(seatUpgrade?.isOverflow);
  const billableSeats = isSeatUpgrade
    ? (seatUpgrade?.remainingSeats ?? 0)
    : (chapterSeatCeiling ?? 0);
  const seatCount = billableSeats;
  const lineItems = useMemo(() => {
    if (isSeatUpgrade && seatUpgrade) {
      return seatUpgrade.lineItems
        .filter((row) => selectedKeys.size === 0 || selectedKeys.has(row.key))
        .map((row) => {
          const mod = modules.find((m) => m.key === row.key);
          return {
            key: row.key,
            name: row.name,
            currency: mod?.currency ?? "INR",
            pricePerMemberPerTenure: row.unitPrice,
            totalCost: row.lineTotal,
          };
        });
    }
    return modules
      .filter((m) => selectedKeys.has(m.key))
      .map((m) => ({
        ...m,
        totalCost: m.pricePerMemberPerTenure * seatCount,
      }));
  }, [isSeatUpgrade, seatUpgrade, modules, selectedKeys, seatCount]);
  const grandTotal = useMemo(
    () => lineItems.reduce((acc, item) => acc + item.totalCost, 0),
    [lineItems]
  );

  const isVoucherApplied = Boolean(appliedVoucher);
  const effectiveTotal = useMemo(() => {
    if (!isVoucherApplied || selectedKeys.size === 0) return grandTotal;
    if (!voucherDetails) return 1;

    let customFormulaFinalPrice: number | null = null;
    if (voucherDetails.discountType === "CUSTOM_FORMULA") {
      const eligibleKeys = voucherDetails.applicableModules?.length
        ? voucherDetails.applicableModules
        : Array.from(selectedKeys);
      const eligibleCart = lineItems
        .filter((item) => eligibleKeys.includes(item.key))
        .reduce((acc, item) => acc + item.totalCost, 0);
      const res = evaluateVoucherFormula(voucherDetails.customFormula || "", {
        cartTotal: eligibleCart,
        moduleCount: eligibleKeys.filter((k) => selectedKeys.has(k)).length,
        formulaTarget: (voucherDetails.formulaTarget as "DISCOUNT" | "FINAL_PRICE") || "DISCOUNT",
      });
      customFormulaFinalPrice = res.valid ? res.finalPrice : eligibleCart;
    }

    return computeVoucherCartTotal({
      lineItems: lineItems.map((item) => ({ key: item.key, totalCost: item.totalCost })),
      discountType: voucherDetails.discountType,
      discountValue: voucherDetails.discountValue,
      maxDiscountCap: voucherDetails.maxDiscountCap,
      applicableModules: voucherDetails.applicableModules,
      customFormulaFinalPrice,
    }).effectiveTotal;
  }, [isVoucherApplied, selectedKeys, grandTotal, voucherDetails, lineItems]);

  const SUPPORTED_VOUCHERS = new Set(["TEST1RS", "1RS", "ONE", "VOUCHER1", "TEST1", "ONEINR"]);
  const SUPPORTED_PPT_VOUCHERS = new Set(["DEMO1RS", "PPT1RS", "1RSPPT", "TESTPPT1RS", "PRESENTATION1RS"]);

  function unlockPresentationSuiteForPurchase() {
    setLockedModules((prevLocked) => {
      const ppt = prevLocked.find((m) => m.key === PPT_MODULE_KEY);
      if (ppt) {
        setModules((prev) => (prev.some((m) => m.key === PPT_MODULE_KEY) ? prev : [...prev, ppt]));
      }
      return prevLocked.filter((m) => m.key !== PPT_MODULE_KEY);
    });
  }

  function commitVoucher(
    code: string,
    details: NonNullable<typeof voucherDetails>,
    isTrial: boolean,
    options?: { removePpt?: boolean }
  ) {
    if (options?.removePpt) {
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        next.delete(PPT_MODULE_KEY);
        return next;
      });
    }
    unlockPresentationSuiteForPurchase();
    setAppliedVoucher(code);
    setVoucherDetails(details);
    setUsedTrialVoucher(isTrial);
    setVoucherInput("");
    setVoucherError(null);
    setPendingVoucher(null);
    setVoucherPptDialogOpen(false);
  }

  function maybeShowPptVoucherDialog(
    code: string,
    details: NonNullable<typeof voucherDetails>,
    isTrial: boolean
  ) {
    const applicable = details.applicableModules ?? [];
    const voucherExcludesPpt =
      applicable.length > 0 && !applicable.includes(PPT_MODULE_KEY);
    const pptSelected = selectedKeys.has(PPT_MODULE_KEY);

    // Only prompt when Presentation Suite is already in the cart.
    if (voucherExcludesPpt && pptSelected) {
      setPendingVoucher({ code, details, isTrial });
      setVoucherPptDialogOpen(true);
      return;
    }

    commitVoucher(code, details, isTrial);
  }

  function handleApplyVoucher() {
    setVoucherError(null);
    const code = voucherInput.trim().toUpperCase();
    if (!code) {
      setVoucherError("Please enter a voucher code.");
      return;
    }
    if (purchaseContext === "addon" && SUPPORTED_VOUCHERS.has(code) && !SUPPORTED_PPT_VOUCHERS.has(code)) {
      setVoucherError("Trial vouchers cannot be used when buying add-on modules.");
      return;
    }
    if (SUPPORTED_PPT_VOUCHERS.has(code)) {
      maybeShowPptVoucherDialog(
        code,
        {
          discountType: "FIXED_TOTAL",
          discountValue: 1,
          description: "1-month Traffic Lights & Presentation Suite trial for ₹1",
          trialTenureMonths: 1,
          applicableModules: ["traffic-lights", "ppt"],
        },
        true
      );
      return;
    }
    if (SUPPORTED_VOUCHERS.has(code)) {
      maybeShowPptVoucherDialog(
        code,
        {
          discountType: "FIXED_TOTAL",
          discountValue: 1,
          description: "1-month Traffic Lights trial for ₹1 (one use per chapter)",
          trialTenureMonths: 1,
          applicableModules: [...DEFAULT_TRIAL_APPLICABLE_MODULES],
        },
        true
      );
      return;
    }

    const params = new URLSearchParams({
      code,
      cartTotal: String(grandTotal),
      moduleKeys: Array.from(selectedKeys).join(","),
    });
    if (chapterId) params.set("chapterId", chapterId);

    // Dynamic backend lookup
    fetch(`/api/public/vouchers/validate?${params.toString()}`)
      .then((res) => res.json())
      .then((body) => {
        if (body.success && (body.data || body.voucher)) {
          const v = body.data || body.voucher;
          if (
            purchaseContext === "addon" &&
            (v.trialTenureMonths || SUPPORTED_VOUCHERS.has(String(v.code).toUpperCase())) &&
            !(v.applicableModules && v.applicableModules.includes("ppt"))
          ) {
            setVoucherError("Trial vouchers cannot be used when buying add-on modules.");
            return;
          }
          const isTrial =
            Boolean(v.trialTenureMonths) || SUPPORTED_VOUCHERS.has(String(v.code).toUpperCase());
          maybeShowPptVoucherDialog(
            v.code,
            {
              discountType: v.discountType,
              discountValue: v.discountValue,
              description: v.description,
              maxDiscountCap: v.maxDiscountCap,
              customFormula: v.customFormula,
              formulaTarget: v.formulaTarget,
              trialTenureMonths: v.trialTenureMonths ?? null,
              applicableModules:
                Array.isArray(v.applicableModules) && v.applicableModules.length > 0
                  ? v.applicableModules
                  : isTrial
                    ? [...DEFAULT_TRIAL_APPLICABLE_MODULES]
                    : null,
            },
            isTrial
          );
        } else {
          setVoucherError(
            body.error || `"${voucherInput}" is not a valid voucher.`
          );
        }
      })
      .catch(() => {
        setVoucherError("Failed to validate voucher. Please try again.");
      });
  }

  function handleRemoveVoucher() {
    setAppliedVoucher(null);
    setVoucherDetails(null);
    setUsedTrialVoucher(false);
    setVoucherError(null);
  }

  useEffect(() => {
    const query = chapterId ? `?chapterId=${encodeURIComponent(chapterId)}` : "";
    fetch(`/api/public/modules${query}`)
      .then((res) => res.json())
      .then((body) => {
        const loaded: ModuleRow[] = (body.data ?? []).map((m: ModuleRow) => ({
          ...m,
          purchasableAtSignup: m.purchasableAtSignup !== false,
        }));
        const owned: string[] = body.activeModuleKeys ?? [];
        setChapterSeatCeiling(body.chapterSeatCeiling ?? null);
        const upgrade = body.seatUpgrade ?? null;
        setSeatUpgrade(upgrade);

        if (purchaseContext === "addon") {
          const available = loaded.filter((m) => !owned.includes(m.key));
          setModules(available);
          setLockedModules([]);
          setSelectedKeys(new Set(available.map((m) => m.key)));
        } else if (upgrade?.isOverflow && upgrade.lineItems?.length) {
          setModules(loaded);
          setLockedModules([]);
          setSelectedKeys(new Set(upgrade.lineItems.map((row: { key: string }) => row.key)));
        } else {
          const buyable = loaded.filter((m) => m.purchasableAtSignup !== false);
          const locked = loaded.filter((m) => m.purchasableAtSignup === false);
          setModules(buyable);
          setLockedModules(locked);
          setSelectedKeys(new Set(buyable.map((m) => m.key)));
        }
      })
      .catch(() => setModules([]))
      .finally(() => setModulesLoaded(true));
  }, [chapterId, purchaseContext]);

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

    // If 0 modules selected (skip or free core only)
    if (moduleKeys.length === 0 || grandTotal <= 0) {
      setStatus("activating");
      setStatusMessage("Activating chapter & signing you in…");
      setErrorMessage(null);
      try {
        const verifyRes = await fetch("/api/public/signup/verify", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chapterId, moduleKeys, bypassPayment: true }),
        });
        if (!verifyRes.ok) throw new Error("Failed to activate chapter.");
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

    // Step 1: Server-Authoritative Session Creation
    setStatus("activating");
    setStatusMessage("Initializing secure Zoho Payments session…");
    setErrorMessage(null);

    try {
      const response = await fetch("/api/public/signup/create-order", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chapterId,
          moduleKeys,
          voucherCode: appliedVoucher || undefined,
          purchaseContext,
          ...(isSeatUpgrade && seatUpgrade
            ? { upgradeMemberBandId: seatUpgrade.recommendedBandId }
            : {}),
        }),
      });

      const resJson = await response.json();
      if (!response.ok || !resJson.success) {
        throw new Error(resJson.error || "Failed to initialize payment order.");
      }

      const orderData = resJson.data;

      // Handle free/bypass returned by backend
      if (orderData.bypassPayment) {
        return handleActivate([]);
      }

      // Step 2: Prefer Zoho full-page hosted checkout (more reliable than iframe widget).
      if (orderData.hosted_checkout_url) {
        setStatusMessage("Redirecting to secure Zoho Payments checkout…");
        window.location.assign(orderData.hosted_checkout_url);
        return;
      }

      const accountId =
        orderData.account_id || process.env.NEXT_PUBLIC_ZOHO_ACCOUNT_ID;
      const apiKey = orderData.api_key || process.env.NEXT_PUBLIC_ZOHO_API_KEY;
      const sessionAmount =
        orderData.session_amount != null
          ? String(orderData.session_amount)
          : parseFloat(orderData.total_amount).toFixed(2);

      if (!window.ZPayments) {
        throw new Error(
          "Zoho Payments SDK (ZPayments.js) is not loaded. Please ensure internet connectivity and that script blocker is disabled."
        );
      }

      if (!accountId || !apiKey) {
        throw new Error(
          "Payment gateway is not configured. Missing Zoho account ID or API key."
        );
      }

      setStatusMessage("Opening Zoho Payments checkout…");

      const zp = new window.ZPayments({
        account_id: accountId,
        domain: "IN",
        otherOptions: {
          api_key: apiKey,
          ...(orderData.zoho_test_mode ? { is_test_mode: true } : {}),
        },
      });

      let widgetResponse: any;
      try {
        widgetResponse = await zp.requestPaymentMethod({
          amount: sessionAmount,
          currency_code: orderData.currency || "INR",
          currency_symbol: "₹",
          payments_session_id: orderData.payments_session_id || undefined,
          business: "BNI Chapter Management",
          description: "Chapter Module Subscriptions",
          invoice_number: orderData.reference_id,
          reference_number: orderData.reference_id,
        });
      } catch (widgetErr: any) {
        console.error("Zoho widget invocation error:", widgetErr);
        throw new Error(widgetErr.message || "Zoho Payments modal encountered an error.");
      } finally {
        try {
          await zp.close();
        } catch {
          // ignore close errors
        }
      }

      if (!widgetResponse?.payment_id) {
        if (widgetResponse?.code === "widget_closed") {
          setStatus("idle");
          setStatusMessage("");
          return;
        }
        throw new Error(widgetResponse?.message || "Payment cancelled or failed in checkout widget.");
      }

      // Step 3: Cryptographic Verification on Backend
      setStatusMessage("Verifying cryptographic payment signature…");

      const verifyRes = await fetch("/api/public/signup/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chapterId,
          moduleKeys,
          payment_id: widgetResponse.payment_id,
          signature: widgetResponse.signature,
          payments_session_id: orderData.payments_session_id,
          reference_id: orderData.reference_id,
          bypassPayment: false,
        }),
      });

      const verifyData = await verifyRes.json();
      if (!verifyRes.ok || !verifyData.success) {
        throw new Error(verifyData.error || "Cryptographic payment verification failed.");
      }

      const active = verifyData.data?.subscribedModules ?? [];
      setActivatedModules(active);
      setPaymentReceipt({
        referenceId: orderData.reference_id,
        paymentId: widgetResponse.payment_id,
        amount: orderData.total_amount,
        currency: orderData.currency || "INR",
        paidAt: new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }),
        gateway: "Zoho Payments",
        modules: active.length > 0 ? active : moduleKeys,
      });

      const autoLogin = verifyData.data?.autoLogin;
      const target = autoLogin?.targetUrl || (autoLogin?.chapterSlug ? `/${autoLogin.chapterSlug}` : "/");
      if (target) setRedirectUrl(target);

      // Perform seamless auto-login
      if (autoLogin?.email && autoLogin?.token) {
        setStatusMessage("Payment verified! Signing you in…");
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
      console.error("[PurchaseStub] Checkout error:", err);
      setStatus("error");
      setStatusMessage("");
      setErrorMessage(
        formatPaymentErrorForUser(err.message || "Payment processing failed. Please try again."),
      );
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
            Your transaction via <strong>Zoho Payments</strong> has been cryptographically verified and processed.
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
                  VERIFIED &amp; PAID
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-muted-foreground block">Order Ref</span>
                  <span className="font-mono font-medium text-foreground">
                    {paymentReceipt.referenceId}
                  </span>
                </div>
                {paymentReceipt.paymentId && (
                  <div>
                    <span className="text-muted-foreground block">Zoho Payment ID</span>
                    <span className="font-mono font-medium text-foreground">
                      {paymentReceipt.paymentId}
                    </span>
                  </div>
                )}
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
              {usedTrialVoucher
                ? "Your 1-month Traffic Lights trial is active. Add Presentation Suite anytime from Billing."
                : "Your subscription is active. You are all set to begin setting up your chapter slides and members."}
            </p>
          </div>
        </CardContent>

        <CardFooter className="flex flex-col sm:flex-row gap-3">
          {usedTrialVoucher && redirectUrl && (
            <Button
              variant="outline"
              className="w-full h-11 text-base"
              onClick={() => {
                try {
                  const u = new URL(redirectUrl, window.location.origin);
                  const slug = u.pathname.split("/").filter(Boolean)[0];
                  window.location.href = slug
                    ? `/${slug}/billing`
                    : "/billing";
                } catch {
                  window.location.href = "/billing";
                }
              }}
            >
              Buy Presentation Suite
            </Button>
          )}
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
      <Script src={ZPAYMENTS_SDK_URL} strategy="lazyOnload" />
      <Card className="mx-auto w-full max-w-2xl shadow-sm border-border">
        <CardHeader>
          <CardTitle className="text-2xl">
            {isSeatUpgrade
              ? "Pay for remaining seats"
              : purchaseContext === "addon"
                ? "Add modules"
                : "Choose your modules"}
          </CardTitle>
          <CardDescription>
            {isSeatUpgrade
              ? "Your chapter grew past its member band. Pay only for the additional seats — not the full band again."
              : purchaseContext === "addon"
                ? "Purchase Presentation Suite or other modules your chapter does not have yet."
                : "Choose Traffic Lights and optionally add Presentation Suite. Vouchers apply to Traffic Lights only."}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-6">
          {!modulesLoaded ? (
            <div className="flex items-center justify-center p-8 text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : modules.length === 0 && lockedModules.length === 0 ? (
            <div className="rounded-md border p-4 text-center text-sm text-muted-foreground">
              {purchaseContext === "addon"
                ? "You already have every available module."
                : "No modules available to purchase."}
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
                    {mod.subFeatures && mod.subFeatures.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {mod.subFeatures.map((feat) => (
                          <span
                            key={feat}
                            className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground"
                          >
                            {feat}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="font-semibold text-sm">
                      {formatCurrency(mod.pricePerMemberPerTenure, mod.currency)}
                    </div>
                    <span className="text-[11px] text-muted-foreground">
                      {usedTrialVoucher || voucherDetails?.trialTenureMonths
                        ? "/ member / 1 mo trial"
                        : "/ member / 6 mo"}
                    </span>
                    <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                      +GST
                    </span>
                  </div>
                </div>
              ))}
              {lockedModules.map((mod) => (
                <div
                  key={mod.key}
                  className="flex items-start gap-4 rounded-lg border border-dashed p-4 bg-muted/30 opacity-90"
                >
                  {appliedVoucher && mod.key === PPT_MODULE_KEY ? (
                    <Checkbox
                      id={`module-locked-${mod.key}`}
                      checked={selectedKeys.has(mod.key)}
                      onCheckedChange={(checked) => {
                        unlockPresentationSuiteForPurchase();
                        setSelectedKeys((prev) => {
                          const next = new Set(prev);
                          if (checked) next.add(PPT_MODULE_KEY);
                          else next.delete(PPT_MODULE_KEY);
                          return next;
                        });
                      }}
                      className="mt-1"
                    />
                  ) : (
                    <div className="mt-1 h-4 w-4 rounded border border-muted-foreground/40" aria-hidden="true" />
                  )}
                  <div className="flex-1 space-y-1">
                    <p className="text-base font-semibold text-foreground">{mod.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {appliedVoucher && mod.key === PPT_MODULE_KEY
                        ? "You can buy this with your voucher cart — voucher discount does not apply to Presentation Suite."
                        : "Available after login — buy from Billing once your chapter is set up."}
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold text-sm text-muted-foreground">
                      {formatCurrency(mod.pricePerMemberPerTenure, mod.currency)}
                    </div>
                    <span className="text-[11px] text-muted-foreground">/ member / 6 mo</span>
                    {appliedVoucher && mod.key === PPT_MODULE_KEY && (
                      <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-wide text-amber-600">
                        Voucher N/A
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Pricing Calculation Summary */}
          {modulesLoaded && seatCount > 0 && (selectedKeys.size > 0 || isSeatUpgrade) && (
            <div className="rounded-xl border border-border/80 bg-muted/40 p-4 space-y-3">
              {isSeatUpgrade && seatUpgrade ? (
                <div className="space-y-2 text-xs pb-2 border-b border-border/60">
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>Current plan</span>
                    <span className="font-semibold text-foreground">
                      {seatUpgrade.currentSeatCeiling} members
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>Active members</span>
                    <span className="font-semibold text-foreground">
                      {seatUpgrade.activeMemberCount}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>Upgrade to</span>
                    <span className="font-semibold text-foreground">
                      {seatUpgrade.recommendedBandLabel} ({seatUpgrade.recommendedSeatCeiling})
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-foreground">Remaining seats to pay</span>
                    <span className="font-bold text-primary">{seatUpgrade.remainingSeats}</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Prorated for ~{seatUpgrade.monthsRemaining} months remaining of your{" "}
                    {seatUpgrade.tenureMonths}-month term.
                  </p>
                </div>
              ) : (
                <div className="flex items-center justify-between text-xs text-muted-foreground pb-2 border-b border-border/60">
                  <span>Chapter Member Band Limit:</span>
                  <span className="font-semibold text-foreground">{seatCount} members</span>
                </div>
              )}
              <div className="space-y-1.5">
                {lineItems.map((item) => (
                  <div key={item.key} className="flex justify-between text-xs">
                    <span>
                      {item.name}{" "}
                      <span className="text-muted-foreground">
                        ({formatCurrency(item.pricePerMemberPerTenure, item.currency)} ×{" "}
                        {isSeatUpgrade ? `${seatCount} remaining` : seatCount}
                        {isSeatUpgrade ? ", prorated" : ""})
                      </span>
                    </span>
                    <span className="font-medium text-foreground">
                      {formatCurrency(item.totalCost, item.currency)}
                    </span>
                    {appliedVoucher &&
                      voucherDetails?.applicableModules &&
                      voucherDetails.applicableModules.length > 0 &&
                      !voucherDetails.applicableModules.includes(item.key) && (
                        <span className="block text-[10px] text-amber-600 font-medium">
                          Full price (voucher N/A)
                        </span>
                      )}
                  </div>
                ))}
              </div>

              {/* Voucher / Coupon Code input & status */}
              <div className="border-t border-border/60 pt-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-foreground flex items-center gap-1.5">
                    <Tag className="h-3.5 w-3.5 text-primary" />
                    Have a Voucher or Promo Code?
                  </span>
                  {appliedVoucher && (
                    <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      Voucher Active
                    </span>
                  )}
                </div>

                {appliedVoucher ? (
                  <div className="flex items-center justify-between p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs">
                    <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <div>
                        <span className="font-semibold tracking-wider">{appliedVoucher}</span>
                        <span className="block text-[11px] text-emerald-700 dark:text-emerald-400">
                          {voucherDetails?.description || "Special Offer: All modules for ₹1.00 total!"}
                        </span>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                      onClick={handleRemoveVoucher}
                    >
                      <X className="h-3.5 w-3.5 mr-1" />
                      Remove
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex gap-2">
                      <Input
                        type="text"
                        placeholder="Enter voucher"
                        value={voucherInput}
                        onChange={(e) => {
                          setVoucherInput(e.target.value);
                          if (voucherError) setVoucherError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleApplyVoucher();
                          }
                        }}
                        className="h-8 text-xs uppercase placeholder:normal-case"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleApplyVoucher}
                        className="h-8 text-xs font-semibold px-3 shrink-0"
                      >
                        Apply
                      </Button>
                    </div>
                    {voucherError && (
                      <p className="text-[11px] text-destructive flex items-center gap-1">
                        <AlertCircle className="h-3 w-3 shrink-0" />
                        {voucherError}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {appliedVoucher && (
                <div className="flex justify-between text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                  <span>Voucher Discount ({appliedVoucher}):</span>
                  <span>-{formatCurrency(Math.max(0, grandTotal - effectiveTotal), lineItems[0]?.currency ?? "INR")}</span>
                </div>
              )}

              <div className="border-t border-border/60 pt-2 flex items-baseline justify-between">
                <div>
                  <span className="text-sm font-semibold text-foreground">Total Investment</span>
                  <span className="text-xs text-muted-foreground block">
                    {appliedVoucher
                      ? selectedKeys.has(PPT_MODULE_KEY)
                        ? "Voucher on Traffic Lights + full price for Presentation Suite"
                        : "Special Voucher pricing"
                      : "For 6 months chapter tenure"}
                  </span>
                </div>
                <div className="text-right">
                  {appliedVoucher && grandTotal > effectiveTotal && (
                    <span className="text-xs text-muted-foreground line-through block">
                      {formatCurrency(grandTotal, lineItems[0]?.currency ?? "INR")}
                    </span>
                  )}
                  <span className={`text-2xl font-bold ${appliedVoucher ? "text-emerald-600 dark:text-emerald-400" : "text-foreground"}`}>
                    {formatCurrency(effectiveTotal, lineItems[0]?.currency ?? "INR")}
                  </span>
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    +GST
                  </span>
                </div>
              </div>
            </div>
          )}

          {errorMessage && (
            <div className="rounded-md bg-destructive/10 border border-destructive/20 p-3 text-xs text-destructive flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span className="whitespace-pre-line">{errorMessage}</span>
            </div>
          )}

          {status === "activating" && (
            <div className="rounded-md bg-primary/10 border border-primary/20 p-3 text-xs text-primary flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}
        </CardContent>

        <CardFooter className="flex flex-col gap-3">
          <Button
            size="lg"
            className="w-full gap-2 bg-red-600 hover:bg-red-700 text-white font-semibold"
            disabled={status === "activating" || !modulesLoaded}
            onClick={() => handleActivate()}
          >
            {status === "activating" ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Processing…</span>
              </>
            ) : selectedKeys.size > 0 ? (
              <>
                <CreditCard className="h-4 w-4" />
                <span>
                  Proceed to Zoho Payment ({formatCurrency(effectiveTotal, lineItems[0]?.currency ?? "INR")}{" "}
                  +GST)
                </span>
              </>
            ) : (
              <span>Skip &amp; Continue with Free Core</span>
            )}
          </Button>

          <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <span>
              Secured by <strong className="font-medium text-foreground">Zoho Payments</strong> (Cards, UPI, Net Banking)
            </span>
          </div>

          <p className="text-center text-xs text-muted-foreground">
            You can add or remove modules at any time from your chapter dashboard.
          </p>
        </CardFooter>
      </Card>

      <Dialog
        open={voucherPptDialogOpen}
        onOpenChange={(open) => {
          setVoucherPptDialogOpen(open);
          if (!open) setPendingVoucher(null);
        }}
      >
        <DialogContent className="sm:max-w-lg gap-0 p-0 overflow-hidden">
          <DialogHeader className="space-y-3 px-6 pt-6 pb-4 border-b border-border/70 text-left">
            <DialogTitle className="text-lg leading-snug pr-6">
              Voucher applies to Traffic Lights only
            </DialogTitle>
            <DialogDescription asChild>
              <div className="space-y-3 text-sm text-muted-foreground text-left">
                <p>
                  This voucher discounts <span className="font-medium text-foreground">Traffic Lights</span>{" "}
                  only. <span className="font-medium text-foreground">Presentation Suite</span> stays at
                  full price if you keep it in your cart.
                </p>
                <div className="rounded-lg border border-amber-200/80 bg-amber-50 px-3.5 py-3 text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-100">
                  <p className="text-xs leading-relaxed">
                    You can still buy Presentation Suite now — the voucher will not reduce its price.
                  </p>
                </div>
              </div>
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="flex-col gap-2 px-6 py-4 sm:flex-col bg-muted/30">
            <Button
              type="button"
              className="w-full h-10"
              onClick={() => {
                if (!pendingVoucher) return;
                commitVoucher(pendingVoucher.code, pendingVoucher.details, pendingVoucher.isTrial);
              }}
            >
              Keep Presentation Suite at full price
            </Button>
            <Button
              type="button"
              variant="outline"
              className="w-full h-10"
              onClick={() => {
                if (!pendingVoucher) return;
                commitVoucher(pendingVoucher.code, pendingVoucher.details, pendingVoucher.isTrial, {
                  removePpt: true,
                });
              }}
            >
              Remove Presentation Suite
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
