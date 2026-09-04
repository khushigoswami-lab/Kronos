"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PptLayoutOptionCard } from "@/components/settings/PptLayoutOptionCard";
import type { PptLayoutOptionValue } from "@/lib/ppt/layout-options";
import { cn } from "@/lib/utils";

type WizardStep = 1 | 2;

export function PptSetupWizard() {
  const router = useRouter();
  const { data: session, update, status } = useSession();
  const chapterId = session?.user?.chapterId ?? null;

  const [step, setStep] = useState<WizardStep>(1);

  // Step 1: BNI Credentials state
  const [bniUsername, setBniUsername] = useState("");
  const [bniPassword, setBniPassword] = useState("");
  const [hasExistingCredentials, setHasExistingCredentials] = useState(false);
  const [isSavingCredentials, setIsSavingCredentials] = useState(false);
  const [credentialsError, setCredentialsError] = useState<string | null>(null);

  // Step 2: PPT Layout Setup state
  const [layout, setLayout] = useState<PptLayoutOptionValue>("CUSTOM");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Initial load: fetch PPT setup and BNI credentials status
  useEffect(() => {
    if (status === "loading") return;
    if (!chapterId) {
      setIsLoading(false);
      return;
    }
    let cancelled = false;

    Promise.all([
      fetch(`/api/chapters/${chapterId}/ppt-setup`)
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null),
      fetch(`/api/chapters/${chapterId}/bni-credentials`)
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null),
    ])
      .then(([pptData, credData]) => {
        if (cancelled) return;
        if (pptData?.pptLayoutOption) {
          setLayout(pptData.pptLayoutOption);
        }
        if (credData?.credential) {
          setHasExistingCredentials(true);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadError("Could not load setup details. Try refreshing.");
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [chapterId, status]);

  // Handle Save Credentials (Step 1 -> 2)
  async function handleSaveCredentials(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!chapterId) return;

    if (hasExistingCredentials && !bniUsername && !bniPassword) {
      // User chooses to keep existing credentials
      setStep(2);
      return;
    }

    if (!bniUsername.trim() || !bniPassword.trim()) {
      setCredentialsError("Please provide both BNI Connect username and password.");
      return;
    }

    setIsSavingCredentials(true);
    setCredentialsError(null);

    try {
      const res = await fetch(`/api/chapters/${chapterId}/bni-credentials`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: bniUsername.trim(), password: bniPassword.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save BNI Connect credentials");
      }
      setHasExistingCredentials(true);
      setStep(2);
    } catch (err) {
      setCredentialsError(err instanceof Error ? err.message : "Failed to connect credentials");
    } finally {
      setIsSavingCredentials(false);
    }
  }

  function handleSkipCredentials() {
    setCredentialsError(null);
    setStep(2);
  }

  // Step 2: Finish PPT Setup
  async function finish() {
    if (!chapterId) return;
    setIsSaving(true);
    setSubmitError(null);
    try {
      const response = await fetch(`/api/chapters/${chapterId}/ppt-setup`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preferredDeckType: "DEFAULT_MEETING_SEQUENCE",
          pptLayoutOption: layout,
          complete: true,
        }),
      });
      if (!response.ok) {
        throw new Error("save failed");
      }
      await update({});
      router.push("/traffic-lights");
      router.refresh();
    } catch {
      setSubmitError("Could not save PPT setup. Please try again.");
    } finally {
      setIsSaving(false);
    }
  }

  if (status === "loading" || isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden="true" />
      </div>
    );
  }

  if (!chapterId) {
    return (
      <Card className="mx-auto w-full max-w-2xl">
        <CardContent className="py-10 text-center text-muted-foreground">
          No chapter is assigned to this account.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="mx-auto w-full max-w-2xl shadow-sm border border-border">
      <CardHeader>
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Step {step} of 2
          </p>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <button
              type="button"
              onClick={() => setStep(1)}
              className={cn("hover:underline transition-colors focus:outline-none", step === 1 ? "font-semibold text-primary" : "")}
            >
              1. Credentials
            </button>
            <span>&bull;</span>
            <button
              type="button"
              onClick={() => setStep(2)}
              className={cn("hover:underline transition-colors focus:outline-none", step === 2 ? "font-semibold text-primary" : "")}
            >
              2. Layout
            </button>
          </div>
        </div>
        <CardTitle className="text-2xl mt-1">
          {step === 1 && "BNI Connect Credentials"}
          {step === 2 && "Choose PPT layout"}
        </CardTitle>
        <CardDescription>
          {step === 1 && "Connect your BNI Connect account to automate Traffic Lights and Sponsor data."}
          {step === 2 && "This sets the chrome look of generated slides for your chapter."}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {loadError && (
          <p className="text-sm text-destructive" role="alert">
            {loadError}
          </p>
        )}
        {submitError && (
          <p className="text-sm text-destructive" role="alert">
            {submitError}
          </p>
        )}

        {/* STEP 1: BNI CONNECT CREDENTIALS */}
        {step === 1 && (
          <form onSubmit={handleSaveCredentials} className="space-y-4">
            {hasExistingCredentials && (
              <div className="rounded-lg border border-emerald-500/20 bg-emerald-50/50 dark:bg-emerald-950/20 p-3.5 text-sm text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 flex-shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>BNI Connect credentials are already configured for this chapter. You can proceed or enter new credentials below.</span>
              </div>
            )}

            {credentialsError && (
              <div className="rounded-lg border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive flex items-center gap-2">
                <AlertCircle className="h-4 w-4 flex-shrink-0" />
                <span>{credentialsError}</span>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="bni-username">BNI Connect Username / Email</Label>
              <Input
                id="bni-username"
                type="text"
                placeholder="e.g. user@bni.com"
                value={bniUsername}
                onChange={(e) => setBniUsername(e.target.value)}
                autoComplete="username"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="bni-password">BNI Connect Password</Label>
              <Input
                id="bni-password"
                type="password"
                placeholder="••••••••"
                value={bniPassword}
                onChange={(e) => setBniPassword(e.target.value)}
                autoComplete="current-password"
              />
            </div>

            <div className="rounded-md border border-dashed border-border bg-muted/20 p-3 text-xs text-muted-foreground flex items-center justify-between">
              <span>Testing or don&apos;t have credentials handy?</span>
              <button
                type="button"
                onClick={handleSkipCredentials}
                className="font-medium text-primary hover:underline ml-2"
              >
                Skip BNI Connect for now &rarr;
              </button>
            </div>
          </form>
        )}

        {/* STEP 2: CHOOSE PPT LAYOUT */}
        {step === 2 && (
          <PptLayoutOptionCard
            chapterId={chapterId}
            hideSave
            value={layout}
            onChange={setLayout}
          />
        )}
      </CardContent>

      <CardFooter className="flex justify-between border-t border-border pt-4">
        <Button
          type="button"
          variant="outline"
          disabled={step === 1 || isSaving || isSavingCredentials}
          onClick={() => setStep(1)}
        >
          Back
        </Button>

        {step === 1 && (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleSkipCredentials}
              disabled={isSavingCredentials}
            >
              Skip for now
            </Button>
            <Button
              type="button"
              onClick={() => handleSaveCredentials()}
              disabled={isSavingCredentials}
            >
              {isSavingCredentials && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              {hasExistingCredentials && !bniUsername ? "Continue to Layout" : "Connect & Continue"}
            </Button>
          </div>
        )}

        {step === 2 && (
          <Button type="button" onClick={finish} disabled={isSaving}>
            {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
            Finish setup
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}
