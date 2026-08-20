"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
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

export function PptSetupWizard() {
  const router = useRouter();
  const { data: session, update, status } = useSession();
  const chapterId = session?.user?.chapterId ?? null;

  const [step, setStep] = useState<1 | 2>(1);
  const [deckType, setDeckType] = useState<PptDeckType>("DEFAULT_MEETING_SEQUENCE");
  const [layout, setLayout] = useState<PptLayoutOptionValue>("CUSTOM");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (status === "loading") return;
    if (!chapterId) {
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    fetch(`/api/chapters/${chapterId}/ppt-setup`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("load failed"))))
      .then((data: { preferredDeckType?: PptDeckType; pptLayoutOption?: PptLayoutOptionValue }) => {
        if (cancelled) return;
        if (data.preferredDeckType) setDeckType(data.preferredDeckType);
        if (data.pptLayoutOption) setLayout(data.pptLayoutOption);
      })
      .catch(() => {
        if (!cancelled) setLoadError("Could not load PPT setup. Try refreshing the page.");
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [chapterId, status]);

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
      // Must pass a truthy payload — next-auth@5's update() with zero args
      // only GETs /api/auth/session and never sets trigger:"update", so the
      // JWT keeps pptSetupCompleted=false and middleware bounces us back here.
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
    <Card className="mx-auto w-full max-w-2xl">
      <CardHeader>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Step {step} of 2
        </p>
        <CardTitle className="text-2xl">
          {step === 1 ? "Choose PPT type" : "Choose PPT layout"}
        </CardTitle>
        <CardDescription>
          {step === 1
            ? "This sets the default meeting deck sequence for your chapter."
            : "This sets the chrome look of generated slides."}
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

        {step === 1 && (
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

        {step === 2 && (
          <PptLayoutOptionCard
            chapterId={chapterId}
            hideSave
            value={layout}
            onChange={setLayout}
          />
        )}
      </CardContent>
      <CardFooter className="flex justify-between">
        <Button
          type="button"
          variant="outline"
          disabled={step === 1 || isSaving}
          onClick={() => setStep(1)}
        >
          Back
        </Button>
        {step === 1 ? (
          <Button type="button" onClick={() => setStep(2)}>
            Continue
          </Button>
        ) : (
          <Button type="button" onClick={finish} disabled={isSaving}>
            {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
            Finish setup
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}
