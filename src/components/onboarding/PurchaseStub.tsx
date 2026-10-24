"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/utils";

type Context = "signup" | "addon" | "renewal" | "seat_upgrade";
type Module = { key: string; name: string; description: string | null; pricePerMemberPerTenure: number; billingModel: string; oneTimePricePaise: number | null; purchasableAtSignup: boolean; purchaseState: string; requiresModuleKey: string | null; servicePurchase?: { id: string; fulfillmentStatus: string } };
type Quote = { id: string; totalPaise: number; expiresAt: string; lines: { key: string; name: string; kind: string; payablePaise: number; discountPaise: number; remainingDays: number | null; tenureDays: number | null; endExclusiveDate: string | null; benefitEnd?: string | null }[] };
export function PurchaseStub({ purchaseContext = "signup", chapterIdOverride = null }: { purchaseContext?: Context; chapterIdOverride?: string | null }) {
  const params = useSearchParams();
  const initialReference = params.get("reference");
  const chapterId = chapterIdOverride ?? params.get("chapterId");
  const [context, setContext] = useState<Context>(purchaseContext);
  const [modules, setModules] = useState<Module[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [voucher, setVoucher] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [deliveryNote, setDeliveryNote] = useState("");
  const [resumeEmail, setResumeEmail] = useState("");
  const [resumePassword, setResumePassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reference, setReference] = useState<string | null>(null);
  const [complete, setComplete] = useState(false);
  const [bands, setBands] = useState<{ id: string; label: string; upperBound: number }[]>([]);
  const [band, setBand] = useState("");
  const [seats, setSeats] = useState(0);
  const idempotency = useRef<{ quoteId: string; key: string } | null>(null);
  const generation = useRef(0);
  const { update } = useSession();
  const queryClient = useQueryClient();
  useEffect(() => {
    const controller = new AbortController();
    setModules([]); setSelected([]); setQuote(null); setReference(initialReference); setComplete(false);
    if (!chapterId) return;
    fetch(`/api/public/modules?chapterId=${encodeURIComponent(chapterId)}`, { signal: controller.signal }).then(async response => {
      const data = await response.json(); if (!response.ok) throw new Error(data.error ?? "Catalog unavailable");
      if (controller.signal.aborted) return;
      setModules(data.data); setBands(data.memberBands ?? []); setSeats(data.chapterSeatCeiling ?? 0);
      const defaultRecurring = data.data.filter((m: Module) => m.billingModel !== "ONE_TIME_PER_CHAPTER" && (context === "signup" ? m.purchasableAtSignup : true) && (context === "renewal" || context === "seat_upgrade" ? ["ACTIVE", "GRACE", "EXPIRED"].includes(m.purchaseState) : !["ACTIVE", "GRACE"].includes(m.purchaseState))).map((m: Module) => m.key);
      const hasPpt = defaultRecurring.includes("ppt");
      const setupModule = data.data.find((m: Module) => (m.key === "ppt-setup-service" || m.billingModel === "ONE_TIME_PER_CHAPTER") && m.purchaseState !== "PURCHASED" && (context === "signup" ? m.purchasableAtSignup : true));
      const initialSelected = hasPpt && setupModule ? [...defaultRecurring, setupModule.key] : defaultRecurring;
      setSelected(initialSelected);
    }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [chapterId, context, initialReference]);
  useEffect(() => {
    const serial = ++generation.current;
    const controller = new AbortController();
    setQuote(null); setError("");
    if (!chapterId || !selected.length || reference || (context === "seat_upgrade" && !band)) return;
    const timer = setTimeout(async () => {
      try {
        const endpoint = context === "signup" ? "/api/public/signup/quote" : `/api/chapters/${chapterId}/purchase-quote`;
        const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal, body: JSON.stringify({ moduleKeys: selected, purchaseContext: context, ...(voucher.trim() ? { voucherCode: voucher.trim() } : {}), ...(context === "seat_upgrade" ? { upgradeMemberBandId: band } : {}) }) });
        const data = await response.json(); if (!response.ok) throw new Error(data.error ?? "Quote unavailable");
        if (!controller.signal.aborted && generation.current === serial) setQuote(data.data);
      } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Quote unavailable"); }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [chapterId, context, selected, voucher, band, reference]);
  async function confirmExisting(ref: string) {
    const response = await fetch("/api/public/signup/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reference_id: ref }) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? "Payment requires review");
    if (data.success) { setComplete(true); await queryClient.invalidateQueries(); await update({}); }
    else setError(data.data?.state === "SESSION_REVIEW" ? "The payment session needs operator reconciliation. Share this order reference with support; do not start another payment." : "Payment is pending. Check this order again; no new charge is needed.");
  }
  async function purchase() {
    if (!quote) return;
    setBusy(true); setError("");
    try {
      if (!idempotency.current || idempotency.current.quoteId !== quote.id) idempotency.current = { quoteId: quote.id, key: crypto.randomUUID() };
      const response = await fetch("/api/public/signup/create-order", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ quoteId: quote.id, idempotencyKey: idempotency.current.key }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error ?? "Checkout unavailable");
      setReference(data.data.referenceId);
      if (data.data.hostedCheckoutUrl) window.location.assign(data.data.hostedCheckoutUrl);
      else await confirmExisting(data.data.referenceId);
    } catch (e) { setError(e instanceof Error ? e.message : "Checkout unavailable"); }
    finally { setBusy(false); }
  }
  if (!chapterId) return <p>Select a chapter to view purchase options.</p>;
  if (complete) return <div role="status"><h2 className="font-semibold">Purchase confirmed</h2><p>Your selected modules are available. Purchased setup is awaiting delivery.</p>{context === "signup" && <Link href="/login">Sign in with your welcome email credentials</Link>}<p>Reference: {reference}</p></div>;
  return <div className="space-y-5">
    {purchaseContext === "signup" && <details className="rounded border p-3"><summary>Resume an earlier signup</summary><form className="mt-3 space-y-3" onSubmit={async e => { e.preventDefault(); setBusy(true); setError(""); try { const response = await fetch("/api/public/signup/resume", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: resumeEmail, password: resumePassword }) }); const data = await response.json(); if (!response.ok) throw new Error(data.error ?? "Signup could not be resumed"); const target = new URL("/onboarding/purchase", window.location.origin); target.searchParams.set("chapterId", data.data.chapterId); if (data.data.referenceId) target.searchParams.set("reference", data.data.referenceId); window.location.assign(target.toString()); } catch (e) { setError(e instanceof Error ? e.message : "Signup could not be resumed"); } finally { setResumePassword(""); setBusy(false); } }}><Input aria-label="Signup email" type="email" autoComplete="username" value={resumeEmail} onChange={e => setResumeEmail(e.target.value)} required /><Input aria-label="Welcome password" type="password" autoComplete="current-password" value={resumePassword} onChange={e => setResumePassword(e.target.value)} required /><Button type="submit" disabled={busy}>Resume pending signup</Button></form></details>}
    {purchaseContext !== "signup" && <label className="block">Purchase type<select className="ml-3 rounded border p-2" value={context} disabled={busy || !!reference} onChange={e => setContext(e.target.value as Context)}><option value="addon">Add modules or setup</option><option value="renewal">Renew selected modules</option><option value="seat_upgrade">Upgrade member band</option></select></label>}
    {context === "seat_upgrade" && <label>New member band<select value={band} onChange={e => setBand(e.target.value)}><option value="">Choose a higher band</option>{bands.filter(b => b.upperBound > seats).map(b => <option key={b.id} value={b.id}>{b.label}</option>)}</select></label>}
    <p className="text-sm text-muted-foreground">Recurring catalog prices cover a full Aprilâ€“September or Octoberâ€“March tenure. Your quote charges the actual remaining days. Setup is optional and charged once per chapter.</p>
    <div className="grid gap-3">{modules.map(m => {
      const service = m.billingModel === "ONE_TIME_PER_CHAPTER";
      const disabled = busy || !!reference || m.purchaseState === "PURCHASED" || (context === "signup" && !m.purchasableAtSignup) || (context === "addon" && ["ACTIVE", "GRACE"].includes(m.purchaseState)) || (["renewal", "seat_upgrade"].includes(context) && (service || !["ACTIVE", "GRACE", "EXPIRED"].includes(m.purchaseState)));
      const displayName = m.key === "ppt-setup-service" ? (m.name.startsWith("Setup Fee") ? m.name : `Setup Fee (${m.name})`) : m.name;
      return <label key={m.key} className="flex gap-3 rounded-lg border p-4"><input type="checkbox" checked={selected.includes(m.key)} disabled={disabled} onChange={e => {
        const checked = e.target.checked;
        setSelected(current => {
          if (checked) {
            const next = current.includes(m.key) ? current : [...current, m.key];
            if (m.key === "ppt") {
              const setup = modules.find(item => (item.key === "ppt-setup-service" || item.billingModel === "ONE_TIME_PER_CHAPTER") && item.purchaseState !== "PURCHASED");
              if (setup && !next.includes(setup.key)) return [...next, setup.key];
            }
            if (m.requiresModuleKey && !next.includes(m.requiresModuleKey)) {
              const reqMod = modules.find(item => item.key === m.requiresModuleKey);
              if (reqMod && reqMod.purchaseState !== "ACTIVE" && reqMod.purchaseState !== "GRACE") {
                return [...next, m.requiresModuleKey];
              }
            }
            return next;
          } else {
            let next = current.filter(k => k !== m.key);
            if (m.key === "ppt") {
              const pptMod = modules.find(item => item.key === "ppt");
              const hasActivePpt = pptMod?.purchaseState === "ACTIVE" || pptMod?.purchaseState === "GRACE";
              if (!hasActivePpt) {
                next = next.filter(k => {
                  const item = modules.find(mod => mod.key === k);
                  return item?.requiresModuleKey !== "ppt";
                });
              }
            }
            return next;
          }
        });
      }} /><span><span className="font-medium">{displayName}</span><span className="ml-2 text-sm">{m.purchaseState}</span><span className="block text-sm text-muted-foreground">{m.description}</span><span className="block text-sm">{formatCurrency(service ? (m.oneTimePricePaise ?? 0) / 100 : m.pricePerMemberPerTenure, "INR")}{service ? " once per chapter" : " per member / full six-month tenure"}</span></span></label>;
    })}</div>
    {modules.filter(m => m.servicePurchase).map(m => <section className="rounded border p-4" key={m.key}><p>{m.name}: {m.servicePurchase!.fulfillmentStatus}</p>{purchaseContext !== "signup" && m.servicePurchase!.fulfillmentStatus !== "FULFILLED" && <><Input aria-label="Service delivery evidence" value={deliveryNote} onChange={e => setDeliveryNote(e.target.value)} placeholder="Delivery evidence / handover note" /><Button disabled={!deliveryNote.trim() || busy} onClick={async () => { setBusy(true); try { const response = await fetch(`/api/chapters/${chapterId}/service-purchases/${m.servicePurchase!.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "FULFILLED", note: deliveryNote }) }); if (!response.ok) throw new Error("Fulfillment could not be saved"); setModules(rows => rows.map(row => row.key === m.key ? { ...row, servicePurchase: { ...m.servicePurchase!, fulfillmentStatus: "FULFILLED" } } : row)); } catch (e) { setError(e instanceof Error ? e.message : "Fulfillment failed"); } finally { setBusy(false); } }}>Record delivered setup</Button></>}</section>)}
    <label className="block">Voucher code<Input value={voucher} disabled={busy || !!reference} onChange={e => setVoucher(e.target.value)} placeholder="Optional voucher" /></label>
    {quote && <div className="rounded-lg border p-4" aria-live="polite">{quote.lines.map(line => <div className="py-1" key={line.key}>{line.name}: {formatCurrency(line.payablePaise / 100, "INR")}{line.kind === "RECURRING" && <span className="block text-xs">{line.remainingDays}/{line.tenureDays} days Â· ends {line.endExclusiveDate}</span>}</div>)}<strong>Total: {formatCurrency(quote.totalPaise / 100, "INR")}</strong><p className="text-xs">Quote expires {new Date(quote.expiresAt).toLocaleTimeString()}</p></div>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {reference ? <div><p>Order reference: {reference}</p><Button disabled={busy} onClick={() => { setBusy(true); confirmExisting(reference).catch(e => setError(e.message)).finally(() => setBusy(false)); }}>Check existing payment</Button></div> : <Button disabled={!quote || busy || new Date(quote.expiresAt) <= new Date()} onClick={purchase}>{busy ? "Preparing checkoutâ€¦" : quote?.totalPaise === 0 ? "Confirm zero-total purchase" : "Continue to payment"}</Button>}
  </div>;
}
