"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, CheckCircle2, PartyPopper, Check } from "lucide-react";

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
    setStatusMessage("Activating…");
    setErrorMessage(null);
    try {
      const response = await fetch("/api/public/signup/activate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chapterId, moduleKeys }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        setStatus("error");
        setStatusMessage("");
        setErrorMessage(body.error || "Something went wrong. Please try again.");
        return;
      }
      const body = await response.json();
      setActivatedModules(body.data?.subscribedModules ?? []);
      setStatus("done");
      setStatusMessage("Account activated");
    } catch {
      setStatus("error");
      setStatusMessage("");
      setErrorMessage("Something went wrong. Please try again.");
    }
  }

  if (!chapterId) {
    return (
      <Card className="mx-auto w-full max-w-lg">
        <CardHeader>
          <CardTitle className="text-2xl">We couldn&apos;t find your signup</CardTitle>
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
      key: m.key,
      name: m.name,
      cost: m.pricePerMemberPerTenure * seatCount,
    }));
  const grandTotal = lineItems.reduce((sum, item) => sum + item.cost, 0);

  return (
    <Card className="mx-auto w-full max-w-2xl">
      <CardHeader>
        <CardTitle className="text-2xl">Choose your plan</CardTitle>
        <CardDescription className="rounded-md border border-status-success-border bg-status-success px-3 py-2 font-medium text-status-success-text">
          Free right now — no card needed. You&apos;re just choosing which
          modules to switch on; billing starts later from the Billing page.
        </CardDescription>
      </CardHeader>

      {modulesLoaded && modules.length === 0 && (
        <CardContent>
          <p className="text-sm text-muted-foreground">
            No modules available yet — contact support.
          </p>
        </CardContent>
      )}

      {modules.length > 0 && (
        <CardContent>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Available plans
          </p>
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {modules.map((m) => {
              const checked = selectedKeys.has(m.key);
              const nameId = `module-${m.key}-name`;
              const subtitleId = `module-${m.key}-subtitle`;
              const featuresId = `module-${m.key}-features`;
              return (
                <label
                  key={m.key}
                  htmlFor={`module-${m.key}`}
                  className={`flex cursor-pointer flex-col gap-3 rounded-md border p-4 transition-colors duration-150 ${
                    checked
                      ? "border-primary bg-primary/5"
                      : "border-border hover:border-primary/40"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex items-center gap-2.5 font-semibold">
                      <Checkbox
                        id={`module-${m.key}`}
                        checked={checked}
                        onCheckedChange={() => toggleModule(m.key)}
                        aria-labelledby={nameId}
                        aria-describedby={`${subtitleId} ${featuresId}`}
                      />
                      <span id={nameId}>
                        <span>{m.name}</span>
                        {" — "}
                        {formatCurrency(m.pricePerMemberPerTenure, m.currency)} / member / 6 mo
                      </span>
                    </span>
                    {checked && (
                      <Check
                        className="h-4 w-4 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  {m.description && (
                    <p id={subtitleId} className="text-sm text-muted-foreground">
                      {m.description}
                    </p>
                  )}
                  <ul id={featuresId} className="space-y-1 text-sm text-muted-foreground">
                    {m.subFeatures.map((feature) => (
                      <li key={feature}>{feature}</li>
                    ))}
                  </ul>
                </label>
              );
            })}
          </div>
        </CardContent>
      )}

      {modules.length > 0 && (
        <CardContent className="sticky bottom-0 space-y-2 border-t border-border bg-card pt-4">
          <p className="text-xs text-muted-foreground">
            {chapterSeatCeiling !== null
              ? `Estimated at ${chapterSeatCeiling} members`
              : "Member count not yet known — total shown per module"}
          </p>
          {lineItems.map((item) => (
            <div key={item.key} className="flex items-center justify-between text-sm">
              <span>{item.name}</span>
              <span style={{ fontFamily: "var(--font-mono)" }}>
                {formatCurrency(item.cost, "INR")}
              </span>
            </div>
          ))}
          <div className="flex items-center justify-between border-t border-border pt-2 font-semibold">
            <span>Total</span>
            <span data-testid="purchase-total" style={{ fontFamily: "var(--font-mono)" }}>
              {formatCurrency(grandTotal, "INR")}
            </span>
          </div>
        </CardContent>
      )}

      <CardContent className="space-y-3">
        {errorMessage && (
          <p role="alert" className="text-sm text-destructive">
            {errorMessage}
          </p>
        )}
        <div role="status" aria-live="polite" className="sr-only">
          {statusMessage}
        </div>
      </CardContent>

      <CardFooter className="flex flex-col gap-2 sm:flex-row">
        <Button
          onClick={() => handleActivate()}
          disabled={status === "activating" || selectedKeys.size === 0}
          aria-busy={status === "activating"}
        >
          {status === "activating" ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mr-2 h-4 w-4" aria-hidden="true" />
          )}
          {selectedKeys.size > 0
            ? `Activate ${selectedKeys.size} selected module${selectedKeys.size === 1 ? "" : "s"}`
            : "Activate selected modules"}
        </Button>
        <Button
          variant="ghost"
          onClick={() => handleActivate([])}
          disabled={status === "activating"}
        >
          Skip for now — I&apos;ll explore first, add modules later from Billing
        </Button>
      </CardFooter>
    </Card>
  );
}
