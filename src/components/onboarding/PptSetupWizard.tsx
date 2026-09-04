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
import type { PptLayoutOptionValue } from "@/lib/ppt/layout-options";

export function PptSetupWizard() {
  const router = useRouter();
  const { data: session, update, status } = useSession();
  const chapterId = session?.user?.chapterId ?? null;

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
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data?.pptLayoutOption) {
          setLayout(data.pptLayoutOption);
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
        <CardTitle className="text-2xl">
          Choose PPT layout
        </CardTitle>
        <CardDescription>
          This sets the chrome look of generated slides for your chapter.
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

        <PptLayoutOptionCard
          chapterId={chapterId}
          hideSave
          value={layout}
          onChange={setLayout}
        />
      </CardContent>

      <CardFooter className="flex justify-end border-t border-border pt-4">
        <Button type="button" onClick={finish} disabled={isSaving}>
          {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
          Finish setup &rarr;
        </Button>
      </CardFooter>
    </Card>
  );
}
