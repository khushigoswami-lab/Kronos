"use client";

import { useState } from "react";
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!username.trim() || !password.trim()) {
      toast.error("Please enter both username and password");
      return;
    }

    setIsSaving(true);

    // Show testing toast immediately
    const testingToast = toast.loading("Testing credentials...");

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

      // Dismiss testing toast
      toast.dismiss(testingToast);

      if (data.validated) {
        // Validation succeeded immediately
        toast.success("Credentials validated successfully!");
        setPassword("");
        setStatus({
          hasCredentials: true,
          isValidated: true,
          lastValidatedAt: new Date(),
          validationError: null,
        });
      } else if (data.validated === false && data.error) {
        // Validation failed
        toast.error(`Invalid credentials: ${data.error}`);
        setStatus({
          hasCredentials: true,
          isValidated: false,
          lastValidatedAt: null,
          validationError: data.error,
        });
      } else {
        // Validation in progress (timeout case)
        toast.success("Credentials saved, validation in progress...");
        setPassword("");
        setStatus({
          hasCredentials: true,
          isValidated: false,
          lastValidatedAt: null,
          validationError: null,
        });
      }

      onSaved?.();
    } catch (error) {
      toast.dismiss(testingToast);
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
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="h-5 w-5" />
          BNI Connect Credentials
        </CardTitle>
        <CardDescription>
          Enter your BNI Connect Global login credentials to enable automatic report fetching.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {status?.hasCredentials && (
          <div className="mb-4 p-3 rounded-md bg-muted">
            <div className="flex items-center gap-2">
              {status.isValidated ? (
                <>
                  <CheckCircle className="h-4 w-4 text-green-600" />
                  <span className="text-sm text-green-600">Credentials validated</span>
                </>
              ) : status.validationError ? (
                <>
                  <AlertCircle className="h-4 w-4 text-red-600" />
                  <span className="text-sm text-red-600">
                    Validation failed: {status.validationError}
                  </span>
                </>
              ) : (
                <>
                  <AlertCircle className="h-4 w-4 text-yellow-600" />
                  <span className="text-sm text-yellow-600">
                    Credentials saved, pending validation
                  </span>
                </>
              )}
            </div>
            {status.lastValidatedAt && (
              <p className="text-xs text-muted-foreground mt-1">
                Last validated: {new Date(status.lastValidatedAt).toLocaleString()}
              </p>
            )}
          </div>
        )}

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
