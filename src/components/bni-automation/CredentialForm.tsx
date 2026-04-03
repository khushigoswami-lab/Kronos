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
  };
  onSaved?: () => void;
}

export function CredentialForm({
  chapterId,
  initialStatus,
  onSaved,
}: CredentialFormProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [status, setStatus] = useState(initialStatus);
  const [validationStatus, setValidationStatus] = useState<string | null>(null);
  const [isPolling, setIsPolling] = useState(false);
  const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Poll for validation status when saving
  useEffect(() => {
    if (isPolling && status?.hasCredentials) {
      const pollStatus = async () => {
        try {
          const response = await fetch(`/api/chapters/${chapterId}/bni-credentials/status`);
          if (response.ok) {
            const data = await response.json();
            setValidationStatus(data.validationStatus);

            // Stop polling when validationStatus is COMPLETED or FAILED
            if (data.validationStatus === "COMPLETED" || data.validationStatus === "FAILED") {
              setIsPolling(false);
              setStatus({
                hasCredentials: true,
                isValidated: data.isValidated,
                lastValidatedAt: data.lastValidatedAt ? new Date(data.lastValidatedAt) : null,
                validationError: data.error,
              });

              if (data.validationStatus === "COMPLETED") {
                toast.success("Success! Schedule auto-enabled.");
              }
            }
          }
        } catch (error) {
          console.error("Error polling status:", error);
        }
      };

      // Poll immediately, then every 1 second
      pollStatus();
      pollIntervalRef.current = setInterval(pollStatus, 1000);

      return () => {
        if (pollIntervalRef.current) {
          clearInterval(pollIntervalRef.current);
        }
      };
    }
  }, [isPolling, chapterId, status?.hasCredentials]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!username.trim() || !password.trim()) {
      toast.error("Please enter both username and password");
      return;
    }

    setIsSaving(true);

    try {
      const response = await fetch(`/api/chapters/${chapterId}/bni-credentials`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to save credentials");
      }

      // POST returned instantly - start polling immediately
      setPassword("");
      setStatus({
        hasCredentials: true,
        isValidated: false,
        lastValidatedAt: null,
        validationError: null,
      });
      setValidationStatus("INITIALIZING"); // Set initial status
      setIsPolling(true); // Start polling right away

      onSaved?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save credentials");
    } finally {
      setIsSaving(false);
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

      toast.success("Credentials removed");
      setUsername("");
      setPassword("");
      setStatus(undefined);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to remove credentials");
    } finally {
      setIsSaving(false);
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
              Enter your BNI Connect Global login credentials to enable automatic report fetching.
            </CardDescription>
          </div>

          {/* Compact Live Status */}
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
              ) : validationStatus === "FAILED" ? (
                <>
                  <AlertCircle className="h-4 w-4 text-status-error-text" />
                  <span className="text-status-error-text font-medium">Failed</span>
                </>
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
          <div className="space-y-2">
            <Label htmlFor="bni-username">Email / Username</Label>
            <Input
              id="bni-username"
              type="email"
              placeholder="your.email@example.com"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={isSaving}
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
                disabled={isSaving}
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

          <div className="flex gap-2">
            <Button type="submit" disabled={isSaving}>
              {isSaving ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : status?.hasCredentials ? (
                "Update Credentials"
              ) : (
                "Save Credentials"
              )}
            </Button>

            {status?.hasCredentials && (
              <Button
                type="button"
                variant="outline"
                onClick={handleDelete}
                disabled={isSaving}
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
