"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, CheckCircle2, PartyPopper } from "lucide-react";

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
import { cn, formatCurrency } from "@/lib/utils";

interface ModuleRow {
  key: string;
  name: string;
  description: string | null;
  pricePerMemberPerTenure: number;
  currency: string;
}

type Status = "idle" | "activating" | "done" | "error";

export function PurchaseStub() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const chapterId = searchParams.get("chapterId");

  const [modules, setModules] = useState<ModuleRow[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<Status>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activatedModules, setActivatedModules] = useState<string[]>([]);

  useEffect(() => {
    fetch("/api/public/modules")
      .then((res) => res.json())
      .then((body) => setModules(body.data ?? []))
      .catch(() => setModules([]));
  }, []);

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

  async function handleActivate() {
    if (!chapterId) return;
    setStatus("activating");
    setErrorMessage(null);
    try {
      const response = await fetch("/api/public/signup/activate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chapterId, moduleKeys: Array.from(selectedKeys) }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        setStatus("error");
        setErrorMessage(body.error || "Something went wrong. Please try again.");
        return;
      }
      const body = await response.json();
      setActivatedModules(body.data?.subscribedModules ?? []);
      setStatus("done");
    } catch {
      setStatus("error");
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
            <CardTitle className="text-2xl">Account activated</CardTitle>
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
          <Button onClick={() => router.push("/login")}>Go to login</Button>
        </CardFooter>
      </Card>
    );
  }

  return (
    <Card className="mx-auto w-full max-w-lg">
      <CardHeader>
        <CardTitle className="text-2xl">Choose your plan</CardTitle>
        <CardDescription>
          No payment required yet — this is a placeholder activation step.
          Pick any add-on modules you want now, or skip this and add them
          later from Billing once you&apos;re logged in.
        </CardDescription>
      </CardHeader>

      {modules.length > 0 && (
        <CardContent>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Available add-ons
          </p>
          <ul className="mt-3 space-y-2">
            {modules.map((m) => {
              const checked = selectedKeys.has(m.key);
              return (
                <li key={m.key}>
                  <label
                    htmlFor={`module-${m.key}`}
                    className={cn(
                      "flex cursor-pointer items-center justify-between gap-3 rounded-md border px-3 py-2.5 text-sm transition-colors duration-150",
                      checked
                        ? "border-primary bg-primary/5"
                        : "border-border hover:bg-accent"
                    )}
                  >
                    <span className="flex items-center gap-2.5">
                      <Checkbox
                        id={`module-${m.key}`}
                        checked={checked}
                        onCheckedChange={() => toggleModule(m.key)}
                      />
                      <span className={checked ? "font-medium" : undefined}>{m.name}</span>
                    </span>
                    <span
                      className="text-muted-foreground"
                      style={{ fontFamily: "var(--font-mono)" }}
                    >
                      {formatCurrency(m.pricePerMemberPerTenure, m.currency)} / member / 6 mo
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </CardContent>
      )}

      <CardContent className="space-y-3">
        {errorMessage && (
          <p role="alert" className="text-sm text-destructive">
            {errorMessage}
          </p>
        )}
      </CardContent>

      <CardFooter>
        <Button onClick={handleActivate} disabled={status === "activating"}>
          {status === "activating" ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mr-2 h-4 w-4" aria-hidden="true" />
          )}
          {selectedKeys.size > 0
            ? `Activate & subscribe to ${selectedKeys.size} module${selectedKeys.size === 1 ? "" : "s"}`
            : "Activate free account"}
        </Button>
      </CardFooter>
    </Card>
  );
}
