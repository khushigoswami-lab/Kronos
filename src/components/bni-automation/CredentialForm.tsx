"use client";

import { useState, useEffect, useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertCircle, CheckCircle, Loader2, Eye, EyeOff, KeyRound } from "lucide-react";
import { toast } from "sonner";

interface CredentialFormProps {
  chapterId: string;
  initialStatus?: {
    hasCredentials: boolean;
    isValidated: boolean;
    lastValidatedAt: Date | null;
    validationError: string | null;
    bniConnectChapterName?: string | null;
  };
  onSaved?: () => void;
  validationKeysRef?: { current: Map<string, string> };
}

export function CredentialForm({
  chapterId,
  initialStatus,
  onSaved,
  validationKeysRef: sharedKeys,
}: CredentialFormProps) {
  const localKeys = useRef(new Map<string, string>());
  const validationKeysRef = sharedKeys ?? localKeys;
  return <ChapterCredentialForm key={chapterId} chapterId={chapterId} initialStatus={initialStatus} onSaved={onSaved} validationKeysRef={validationKeysRef} />;
}

function ChapterCredentialForm({
  chapterId,
  initialStatus,
  onSaved,
  validationKeysRef,
}: CredentialFormProps & { validationKeysRef: { current: Map<string, string> } }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [bniConnectChapterName, setBniConnectChapterName] = useState(
    initialStatus?.bniConnectChapterName ?? ""
  );
  const [showPassword, setShowPassword] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isValidating, setIsValidating] = useState(false);
  const [status, setStatus] = useState(initialStatus);
  const [validationStatus, setValidationStatus] = useState<string | null>(null);
  const [isPolling, setIsPolling] = useState(false);
  const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const activeRef = useRef(true);

  useEffect(() => {
    activeRef.current = true;
    return () => { activeRef.current = false; };
  }, []);

  useEffect(() => {
    setBniConnectChapterName(initialStatus?.bniConnectChapterName ?? "");
    setStatus(initialStatus);
  }, [initialStatus]);

  useEffect(() => {
    if (isPolling && status?.hasCredentials) {
      const pollStatus = async () => {
        try {
          const response = await fetch(`/api/chapters/${chapterId}/bni-credentials/status`);
          if (response.ok) {
            const data = await response.json();
            if (!activeRef.current) return;
            setValidationStatus(data.validationStatus);

            if (data.validationStatus === "COMPLETED" || data.validationStatus === "FAILED") {
              setIsPolling(false);
              const validationErrorMessage =
                typeof data.validationError === "string" && data.validationError.trim()
                  ? data.validationError.trim()
                  : data.hasValidationError || data.validationStatus === "FAILED"
                    ? "Credential validation failed. Update the credentials and validate again."
                    : null;
              setStatus((prev) => ({
                hasCredentials: true,
                isValidated: data.isValidated,
                lastValidatedAt: data.lastValidatedAt ? new Date(data.lastValidatedAt) : null,
                validationError: validationErrorMessage,
                bniConnectChapterName: prev?.bniConnectChapterName ?? bniConnectChapterName,
              }));

              if (data.validationStatus === "COMPLETED") {
                toast.success("Credentials validated. Enable scheduled fetches when ready.");
              }
              onSaved?.();
            }
          }
        } catch (error) {
          console.error("Error polling status:", error);
        }
      };

      pollStatus();
      pollIntervalRef.current = setInterval(pollStatus, 1000);

      return () => {
        if (pollIntervalRef.current) {
          clearInterval(pollIntervalRef.current);
        }
      };
    }
  }, [isPolling, chapterId, status?.hasCredentials, bniConnectChapterName]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const hasCredsInput = Boolean(username.trim() && password.trim());
    const chapterOnlyUpdate = status?.hasCredentials && !username.trim() && !password.trim();

    if (!hasCredsInput && !chapterOnlyUpdate) {
      toast.error(
        status?.hasCredentials
          ? "Enter credentials to update, or leave them blank to only save the BNI chapter name"
          : "Please enter username, password, and optionally the BNI Connect chapter name"
      );
      return;
    }

    if (hasCredsInput && (!username.trim() || !password.trim())) {
      toast.error("Please enter both username and password");
      return;
    }

    setIsSaving(true);

    try {
      const body: Record<string, string | null> = {
        bniConnectChapterName: bniConnectChapterName.trim() || null,
      };
      if (hasCredsInput) {
        body.username = username;
        body.password = password;
      }

      const response = await fetch(`/api/chapters/${chapterId}/bni-credentials`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to save credentials");
      }
      validationKeysRef.current.delete(chapterId);
      if (!activeRef.current) return;

      if (hasCredsInput) {
        setPassword("");
        setStatus({
          hasCredentials: true,
          isValidated: false,
          lastValidatedAt: null,
          validationError: null,
          bniConnectChapterName: bniConnectChapterName.trim() || null,
        });
        setValidationStatus("PENDING_VALIDATION");
        setIsPolling(false);
        toast.success("Credentials saved. Validate them explicitly before enabling automation.");
      } else {
        setStatus((prev) =>
          prev
            ? {
                ...prev,
                bniConnectChapterName: bniConnectChapterName.trim() || null,
              }
            : prev
        );
        toast.success("BNI Connect chapter name saved");
      }

      onSaved?.();
    } catch (error) {
      if (activeRef.current) toast.error(error instanceof Error ? error.message : "Failed to save credentials");
    } finally {
      if (activeRef.current) setIsSaving(false);
    }
  };

  const handleValidate = async () => {
    const idempotencyKey = validationKeysRef.current.get(chapterId) ?? crypto.randomUUID();
    validationKeysRef.current.set(chapterId, idempotencyKey);
    setIsValidating(true);

    try {
      const response = await fetch(`/api/chapters/${chapterId}/bni-fetch/commands`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "VALIDATE",
          idempotencyKey,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Failed to request credential validation");
      }
      validationKeysRef.current.delete(chapterId);
      if (!activeRef.current) return;

      setStatus((previous) =>
        previous
          ? { ...previous, isValidated: false, validationError: null }
          : previous,
      );
      setValidationStatus("INITIALIZING");
      setIsPolling(true);
      toast.success("Credential validation requested");
      onSaved?.();
    } catch (error) {
      if (activeRef.current) toast.error(error instanceof Error ? error.message : "Failed to request credential validation");
    } finally {
      if (activeRef.current) setIsValidating(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm("Are you sure you want to remove the BNI credentials?")) {
      return;
    }

    setIsSaving(true);

    try {
      const response = await fetch(`/api/chapters/${chapterId}/bni-credentials`, {
        method: "DELETE",
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Failed to remove credentials");
      }

      if (!activeRef.current) return;
      toast.success("Credentials removed");
      setUsername("");
      setPassword("");
      setBniConnectChapterName("");
      setStatus(undefined);
      setValidationStatus(null);
      setIsPolling(false);
    } catch (error) {
      if (activeRef.current) toast.error(error instanceof Error ? error.message : "Failed to remove credentials");
    } finally {
      if (activeRef.current) setIsSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5" />
              BNI Connect Credentials
            </CardTitle>
            <CardDescription>
              Save credentials, validate them explicitly, then choose whether to enable report fetching.
            </CardDescription>
          </div>

          {status?.hasCredentials && (
            <div className="flex items-center gap-2 text-sm flex-shrink-0">
              {validationStatus === "INITIALIZING" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-status-info-text" />
                  <span className="text-status-info-text font-medium">Initializing...</span>
                </>
              ) : validationStatus === "LOGGING_IN" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-status-info-text" />
                  <span className="text-status-info-text font-medium">Logging...</span>
                </>
              ) : validationStatus === "VERIFYING_ACCESS" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-status-info-text" />
                  <span className="text-status-info-text font-medium">Verifying...</span>
                </>
              ) : validationStatus === "COMPLETED" ? (
                <>
                  <CheckCircle className="h-4 w-4 text-status-success-text" />
                  <span className="text-status-success-text font-medium">Success!</span>
                </>
              ) : validationStatus === "FAILED" || (!status.isValidated && Boolean(status.validationError)) ? (
                <>
                  <AlertCircle className="h-4 w-4 text-status-error-text" />
                  <span className="text-status-error-text font-medium">Failed</span>
                </>
              ) : validationStatus === "PENDING_VALIDATION" || !status.isValidated ? (
                <span className="text-status-warning-text font-medium">Validation required</span>
              ) : status.isValidated ? (
                <>
                  <CheckCircle className="h-4 w-4 text-status-success-text" />
                  <span className="text-status-success-text font-medium">Success!</span>
                </>
              ) : null}
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          {!status?.isValidated && status?.validationError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
            >
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{status.validationError}</span>
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="bni-username">Email / Username</Label>
            <Input
              id="bni-username"
              type="email"
              placeholder="your.email@example.com"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={isSaving || isValidating}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="bni-password">Password</Label>
            <div className="relative">
              <Input
                id="bni-password"
                type={showPassword ? "text" : "password"}
                placeholder={status?.hasCredentials ? "Enter new password to update" : "Enter password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isSaving || isValidating}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="absolute right-0 top-0 h-full px-3 hover:bg-transparent"
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="bni-connect-chapter-name">Chapter Name</Label>
            <Input
              id="bni-connect-chapter-name"
              type="text"
              placeholder="e.g. Kronos"
              value={bniConnectChapterName}
              onChange={(e) => setBniConnectChapterName(e.target.value)}
              disabled={isSaving || isValidating}
            />
            <p className="text-xs text-muted-foreground">
              Exact chapter name as shown in BNI Connect. Helps fetching when your app
              chapter name differs (e.g. app: Test_Kronos, BNI: Kronos). Leave blank to
              use the app chapter name.
            </p>
          </div>

          <div className="flex gap-2">
            <Button type="submit" disabled={isSaving || isValidating}>
              {isSaving ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : status?.hasCredentials ? (
                "Save"
              ) : (
                "Save Credentials"
              )}
            </Button>

            {status?.hasCredentials && (
              <Button
                type="button"
                variant="secondary"
                onClick={handleValidate}
                disabled={isSaving || isValidating}
              >
                {isValidating ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Requesting validation...
                  </>
                ) : (
                  "Validate Credentials"
                )}
              </Button>
            )}

            {status?.hasCredentials && (
              <Button
                type="button"
                variant="outline"
                onClick={handleDelete}
                disabled={isSaving || isValidating}
              >
                Remove
              </Button>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
