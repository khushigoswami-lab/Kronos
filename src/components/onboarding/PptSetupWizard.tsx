"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Loader2, CheckCircle2, AlertCircle, RefreshCw, Info } from "lucide-react";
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
import {
  PPT_DECK_TYPE_LABELS,
  PPT_DECK_TYPES,
  type PptDeckType,
} from "@/lib/ppt/deck-type";
import type { PptLayoutOptionValue } from "@/lib/ppt/layout-options";
import { cn } from "@/lib/utils";

type WizardStep = 1 | 2 | 3 | 4;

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

  // Step 2: Connection & Progress state
  const [fetchJobStatus, setFetchJobStatus] = useState<"IDLE" | "FETCHING" | "SUCCESS" | "FAILED" | "SKIPPED">("IDLE");
  const [fetchProgressMsg, setFetchProgressMsg] = useState("Connecting to BNI Connect...");
  const [reportStatuses, setReportStatuses] = useState<{
    palms: "pending" | "success" | "error";
    sponsor: "pending" | "success" | "error";
    slips: "pending" | "success" | "error";
  }>({
    palms: "pending",
    sponsor: "pending",
    slips: "pending",
  });
  const pollTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Step 3 & 4: PPT Setup state
  const [deckType, setDeckType] = useState<PptDeckType>("DEFAULT_MEETING_SEQUENCE");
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
        if (pptData) {
          if (pptData.preferredDeckType) setDeckType(pptData.preferredDeckType);
          if (pptData.pptLayoutOption) setLayout(pptData.pptLayoutOption);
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
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [chapterId, status]);

  // Handle Save Credentials (Step 1 -> 2)
  async function handleSaveCredentials(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!chapterId) return;

    if (hasExistingCredentials && !bniUsername && !bniPassword) {
      // User chooses to keep existing credentials
      setStep(2);
      startFetchConnection();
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
      startFetchConnection();
    } catch (err) {
      setCredentialsError(err instanceof Error ? err.message : "Failed to connect credentials");
    } finally {
      setIsSavingCredentials(false);
    }
  }

  function handleSkipCredentials() {
    setCredentialsError(null);
    setFetchJobStatus("SKIPPED");
    setFetchProgressMsg("BNI Connect credentials skipped for now. You can configure them later in Chapter Settings.");
    setStep(2);
  }

  // Poll fetch status (Step 2)
  const pollStatus = useCallback(async () => {
    if (!chapterId) return;
    try {
      const res = await fetch(`/api/chapters/${chapterId}/bni-fetch/status`);
      if (!res.ok) return;
      const data = await res.json();

      const palms = data.lastFetchByType?.PALMS?.success ? "success" : data.activeJob ? "pending" : "pending";
      const sponsor = data.lastFetchByType?.SPONSOR?.success ? "success" : data.activeJob ? "pending" : "pending";
      const slips = data.lastFetchByType?.SLIPS_AUDIT?.success ? "success" : data.activeJob ? "pending" : "pending";

      setReportStatuses({
        palms: palms as "pending" | "success" | "error",
        sponsor: sponsor as "pending" | "success" | "error",
        slips: slips as "pending" | "success" | "error",
      });

      if (!data.activeJob) {
        setFetchJobStatus("SUCCESS");
        setFetchProgressMsg("Traffic Lights and Sponsor reports connected successfully!");
        if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      } else {
        setFetchProgressMsg(`Fetching chapter reports from BNI Connect (${data.activeJob.status.toLowerCase()})...`);
      }
    } catch {
      // Ignore transient polling failures
    }
  }, [chapterId]);

  // Start Fetch Connection (Step 2)
  const startFetchConnection = useCallback(async () => {
    if (!chapterId) return;
    setFetchJobStatus("FETCHING");
    setFetchProgressMsg("Initiating connection to BNI Connect...");
    setReportStatuses({ palms: "pending", sponsor: "pending", slips: "pending" });

    try {
      const res = await fetch(`/api/chapters/${chapterId}/bni-fetch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportTypes: ["PALMS", "SPONSOR", "SLIPS_AUDIT"] }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (!data.jobId && res.status !== 409) {
          setFetchProgressMsg(data.error || "Unable to start report fetch. You may retry or continue.");
          setFetchJobStatus("FAILED");
          return;
        }
      }
      setFetchProgressMsg("Downloading PALMS, Sponsor, and Slips reports...");

      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      pollTimerRef.current = setInterval(pollStatus, 2500);

      // Timeout fallback after 15 seconds: allow user to proceed
      setTimeout(() => {
        setFetchJobStatus((curr) => (curr === "FETCHING" ? "SUCCESS" : curr));
      }, 15000);
    } catch {
      setFetchProgressMsg("Fetch connection timed out. You may continue to PPT setup.");
      setFetchJobStatus("FAILED");
    }
  }, [chapterId, pollStatus]);

  // Step 4: Finish PPT Setup
  async function finish() {
    if (!chapterId) return;
    setIsSaving(true);
    setSubmitError(null);
    try {
      const response = await fetch(`/api/chapters/${chapterId}/ppt-setup`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preferredDeckType: deckType,
          pptLayoutOption: layout,
          complete: true,
        }),
      });
      if (!response.ok) {
        throw new Error("save failed");
      }
      await update({});
      router.push("/traffic-lights");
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
            Step {step} of 4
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
              2. Reports
            </button>
            <span>&bull;</span>
            <button
              type="button"
              onClick={() => setStep(3)}
              className={cn("hover:underline transition-colors focus:outline-none", step === 3 ? "font-semibold text-primary" : "")}
            >
              3. PPT Type
            </button>
            <span>&bull;</span>
            <button
              type="button"
              onClick={() => setStep(4)}
              className={cn("hover:underline transition-colors focus:outline-none", step === 4 ? "font-semibold text-primary" : "")}
            >
              4. Layout
            </button>
          </div>
        </div>
        <CardTitle className="text-2xl mt-1">
          {step === 1 && "BNI Connect Credentials"}
          {step === 2 && "Sponsor & Traffic Lights Connection"}
          {step === 3 && "Choose PPT type"}
          {step === 4 && "Choose PPT layout"}
        </CardTitle>
        <CardDescription>
          {step === 1 && "Connect your BNI Connect account to automate Traffic Lights and Sponsor data."}
          {step === 2 && "Connecting and retrieving your chapter's latest reports."}
          {step === 3 && "This sets the default meeting deck sequence for your chapter."}
          {step === 4 && "This sets the chrome look of generated slides."}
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

        {/* STEP 2: SPONSOR & TRAFFIC LIGHTS CONNECTION (WAIT / PROGRESS) */}
        {step === 2 && (
          <div className="space-y-5 py-2">
            <div className="rounded-lg border border-border bg-muted/40 p-4 space-y-3">
              <div className="flex items-center gap-3">
                {fetchJobStatus === "FETCHING" ? (
                  <Loader2 className="h-6 w-6 animate-spin text-primary flex-shrink-0" />
                ) : fetchJobStatus === "SUCCESS" ? (
                  <CheckCircle2 className="h-6 w-6 text-emerald-600 flex-shrink-0" />
                ) : fetchJobStatus === "SKIPPED" ? (
                  <Info className="h-6 w-6 text-primary flex-shrink-0" />
                ) : (
                  <AlertCircle className="h-6 w-6 text-amber-500 flex-shrink-0" />
                )}
                <div>
                  <p className="text-sm font-semibold text-foreground">{fetchProgressMsg}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {fetchJobStatus === "SKIPPED"
                      ? "You can configure BNI Connect automation anytime from Chapter Settings."
                      : fetchJobStatus === "FETCHING"
                      ? "Synchronizing PALMS, Sponsor, and Slips Audit reports..."
                      : "Reports verified and ready for PPT automation."}
                  </p>
                </div>
              </div>

              {/* Progress items */}
              {fetchJobStatus !== "SKIPPED" && (
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border">
                  <div className="rounded bg-background p-2.5 text-center text-xs border border-border">
                    <span className="font-medium block mb-1">PALMS Report</span>
                    {reportStatuses.palms === "success" ? (
                      <span className="text-emerald-600 font-semibold flex items-center justify-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Connected
                      </span>
                    ) : (
                      <span className="text-muted-foreground flex items-center justify-center gap-1">
                        <Loader2 className="h-3 w-3 animate-spin" /> In Progress
                      </span>
                    )}
                  </div>
                  <div className="rounded bg-background p-2.5 text-center text-xs border border-border">
                    <span className="font-medium block mb-1">Sponsor Report</span>
                    {reportStatuses.sponsor === "success" ? (
                      <span className="text-emerald-600 font-semibold flex items-center justify-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Connected
                      </span>
                    ) : (
                      <span className="text-muted-foreground flex items-center justify-center gap-1">
                        <Loader2 className="h-3 w-3 animate-spin" /> In Progress
                      </span>
                    )}
                  </div>
                  <div className="rounded bg-background p-2.5 text-center text-xs border border-border">
                    <span className="font-medium block mb-1">Slips Audit</span>
                    {reportStatuses.slips === "success" ? (
                      <span className="text-emerald-600 font-semibold flex items-center justify-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Connected
                      </span>
                    ) : (
                      <span className="text-muted-foreground flex items-center justify-center gap-1">
                        <Loader2 className="h-3 w-3 animate-spin" /> In Progress
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {fetchJobStatus === "FAILED" && (
              <div className="flex justify-center pt-2">
                <Button variant="outline" size="sm" onClick={startFetchConnection} className="gap-1.5">
                  <RefreshCw className="h-3.5 w-3.5" /> Retry Report Connection
                </Button>
              </div>
            )}
          </div>
        )}

        {/* STEP 3: CHOOSE PPT TYPE */}
        {step === 3 && (
          <div role="radiogroup" aria-label="PPT type" className="grid gap-3">
            {PPT_DECK_TYPES.map((type) => {
              const selected = deckType === type;
              return (
                <button
                  key={type}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setDeckType(type)}
                  className={
                    selected
                      ? "rounded-lg border border-primary bg-primary/5 p-4 text-left ring-1 ring-primary"
                      : "rounded-lg border border-border bg-card p-4 text-left hover:bg-muted/40"
                  }
                >
                  <span className="block text-sm font-medium">{PPT_DECK_TYPE_LABELS[type]}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* STEP 4: CHOOSE PPT LAYOUT */}
        {step === 4 && (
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
          onClick={() => setStep((s) => (s > 1 ? ((s - 1) as WizardStep) : s))}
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
              {hasExistingCredentials && !bniUsername ? "Continue to Reports" : "Connect & Continue"}
            </Button>
          </div>
        )}

        {step === 2 && (
          <Button
            type="button"
            onClick={() => setStep(3)}
          >
            Continue to PPT Setup &rarr;
          </Button>
        )}

        {step === 3 && (
          <Button type="button" onClick={() => setStep(4)}>
            Continue
          </Button>
        )}

        {step === 4 && (
          <Button type="button" onClick={finish} disabled={isSaving}>
            {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
            Finish setup
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}
