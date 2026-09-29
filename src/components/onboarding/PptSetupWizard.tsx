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

export function PptSetupWizard() {
  const router = useRouter();
  const { data: session, update, status } = useSession();
  const chapterId = session?.user?.chapterId ?? null;

  const [bniUsername, setBniUsername] = useState("");
  const [bniPassword, setBniPassword] = useState("");
  const [bniConnectChapterName, setBniConnectChapterName] = useState("");
  const [hasExistingCredentials, setHasExistingCredentials] = useState(false);
  const [isSavingCredentials, setIsSavingCredentials] = useState(false);
  const [credentialsError, setCredentialsError] = useState<string | null>(null);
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

    fetch(`/api/chapters/${chapterId}/bni-credentials`)
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null)
      .then((credData) => {
        if (cancelled) return;
        if (credData?.hasCredentials) {
          setHasExistingCredentials(true);
        }
        if (typeof credData?.bniConnectChapterName === "string") {
          setBniConnectChapterName(credData.bniConnectChapterName);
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

  async function completeSetup() {
    if (!chapterId) return;
    setIsSaving(true);
    setSubmitError(null);
    try {
      const response = await fetch(`/api/chapters/${chapterId}/ppt-setup`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preferredDeckType: "DEFAULT_MEETING_SEQUENCE",
          pptLayoutOption: "CUSTOM",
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
      setSubmitError("Could not finish setup. Please try again.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleSaveCredentials(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!chapterId) return;

    if (hasExistingCredentials && !bniUsername && !bniPassword) {
      const chapterName = bniConnectChapterName.trim();
      if (chapterName) {
        setIsSavingCredentials(true);
        setCredentialsError(null);
        try {
          const res = await fetch(`/api/chapters/${chapterId}/bni-credentials`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ bniConnectChapterName: chapterName }),
          });
          const data = await res.json();
          if (!res.ok) {
            throw new Error(data.error || "Failed to save chapter name");
          }
        } catch (err) {
          setCredentialsError(err instanceof Error ? err.message : "Failed to save chapter name");
          setIsSavingCredentials(false);
          return;
        } finally {
          setIsSavingCredentials(false);
        }
      }
      await completeSetup();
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
        body: JSON.stringify({
          username: bniUsername.trim(),
          password: bniPassword.trim(),
          bniConnectChapterName: bniConnectChapterName.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save BNI Connect credentials");
      }
      setHasExistingCredentials(true);
      await completeSetup();
    } catch (err) {
      setCredentialsError(err instanceof Error ? err.message : "Failed to connect credentials");
    } finally {
      setIsSavingCredentials(false);
    }
  }

  async function handleSkipCredentials() {
    setCredentialsError(null);
    await completeSetup();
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

  const busy = isSaving || isSavingCredentials;

  return (
    <Card className="mx-auto w-full max-w-2xl shadow-sm border border-border">
      <CardHeader>
        <CardTitle className="text-2xl">BNI Connect Credentials</CardTitle>
        <CardDescription>
          Connect your BNI Connect account to automate Traffic Lights and Sponsor data.
          Slide layouts are configured later under Layouts.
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

        <form onSubmit={handleSaveCredentials} className="space-y-4">
          {hasExistingCredentials && (
            <div className="rounded-lg border border-emerald-500/20 bg-emerald-50/50 dark:bg-emerald-950/20 p-3.5 text-sm text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 flex-shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                BNI Connect credentials are already configured for this chapter. You can finish
                setup or enter new credentials below.
              </span>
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

          <div className="space-y-2">
            <Label htmlFor="bni-chapter-name">Chapter Name</Label>
            <Input
              id="bni-chapter-name"
              type="text"
              placeholder="e.g. Kronos"
              value={bniConnectChapterName}
              onChange={(e) => setBniConnectChapterName(e.target.value)}
              autoComplete="organization"
            />
            <p className="text-xs text-muted-foreground">
              Exact chapter name as shown in BNI Connect. Helps the fetcher select the right
              chapter when your app name differs.
            </p>
          </div>

          <div className="rounded-md border border-dashed border-border bg-muted/20 p-3 text-xs text-muted-foreground flex items-center justify-between">
            <span>Testing or don&apos;t have credentials handy?</span>
            <button
              type="button"
              onClick={() => void handleSkipCredentials()}
              disabled={busy}
              className="font-medium text-primary hover:underline ml-2 disabled:opacity-50"
            >
              Skip BNI Connect for now &rarr;
            </button>
          </div>
        </form>
      </CardContent>

      <CardFooter className="flex justify-end gap-2 border-t border-border pt-4">
        <Button
          type="button"
          variant="outline"
          onClick={() => void handleSkipCredentials()}
          disabled={busy}
        >
          Skip for now
        </Button>
        <Button type="button" onClick={() => void handleSaveCredentials()} disabled={busy}>
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
          {hasExistingCredentials && !bniUsername ? "Finish setup" : "Connect & Finish"}
        </Button>
      </CardFooter>
    </Card>
  );
}
