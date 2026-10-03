"use client";

import { useState } from "react";
import { Mail, X, Loader2, ShieldCheck } from "lucide-react";

interface OtpModalProps {
  open: boolean;
  onClose: () => void;
  /** The verified grant is HttpOnly; no OTP code leaves this component. */
  onVerified: () => void;
  token: string;
  memberId: string;
  email: string;
}

export function OtpModal({
  open,
  onClose,
  onVerified,
  token,
  memberId,
  email,
}: OtpModalProps) {
  const [step, setStep] = useState<"send" | "verify">("send");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [serverMaskedEmail, setServerMaskedEmail] = useState("");

  // Compute masked email from current prop (re-computes when email changes)
  const maskedEmail = serverMaskedEmail || (() => {
    if (!email) return "";
    const [local, domain] = email.split("@");
    if (!domain) return email;
    const visible = local.slice(0, Math.min(2, local.length));
    return `${visible}${"*".repeat(Math.max(local.length - 2, 3))}@${domain}`;
  })();

  if (!open) return null;

  async function handleSend() {
    setError("");
    setLoading(true);

    try {
      const res = await fetch(`/api/public/${token}/otp/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send OTP");

      setServerMaskedEmail(data.maskedEmail);
      setStep("verify");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send OTP");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerify() {
    if (code.length !== 6) {
      setError("Please enter the 6-digit code");
      return;
    }

    setError("");
    setLoading(true);

    try {
      const res = await fetch(`/api/public/${token}/otp/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId, code }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Verification failed");

      onVerified();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed");
    } finally {
      setLoading(false);
    }
  }

  function handleResend() {
    setStep("send");
    setCode("");
    setError("");
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative bg-card rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-6 pb-2">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-full bg-primary/10">
              <ShieldCheck className="w-5 h-5 text-primary" />
            </div>
            <h3 className="text-lg font-semibold text-foreground">
              Email Verification
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-accent transition-colors"
          >
            <X className="w-5 h-5 text-muted-foreground" />
          </button>
        </div>

        <div className="px-6 pb-6 pt-2">
          {step === "send" ? (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                We&apos;ll send a verification code to your registered email to
                confirm your identity before submitting the profile.
              </p>

              <div className="flex items-center gap-3 p-3 rounded-lg bg-muted border border-border">
                <Mail className="w-5 h-5 text-muted-foreground shrink-0" />
                <span className="text-sm font-medium text-foreground">
                  {maskedEmail || "Your registered email on BNI Connect"}
                </span>
              </div>

              {/*
                We previously disabled the Send button when the client didn't
                yet know the masked email. With the OTP-first flow, the
                profile (and hence email) loads AFTER OTP verification — so
                the client is intentionally blind to the email at first paint.
                The send endpoint authoritatively decides if no email is on
                file (returns 400) and surfaces the message via `setError`.
              */}

              {error && (
                <p className="text-sm text-status-error-text bg-status-error rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <button
                type="button"
                onClick={handleSend}
                disabled={loading}
                className="w-full py-3 rounded-xl bg-primary hover:bg-primary/85 text-primary-foreground font-semibold text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Mail className="w-4 h-4" />
                )}
                {loading ? "Sending..." : "Send Verification Code"}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Enter the 6-digit code sent to{" "}
                <span className="font-medium text-foreground">{maskedEmail}</span>
              </p>

              <div>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => {
                    const v = e.target.value.replace(/\D/g, "").slice(0, 6);
                    setCode(v);
                  }}
                  className="w-full text-center text-3xl font-mono tracking-[0.5em] py-4 rounded-lg border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-ring/30 focus:border-primary/50 transition-all"
                  placeholder="------"
                  maxLength={6}
                  autoFocus
                />
              </div>

              {error && (
                <p className="text-sm text-status-error-text bg-status-error rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <button
                type="button"
                onClick={handleVerify}
                disabled={loading || code.length !== 6}
                className="w-full py-3 rounded-xl bg-primary hover:bg-primary/85 text-primary-foreground font-semibold text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
                {loading ? "Verifying..." : "Verify & Submit"}
              </button>

              <div className="text-center">
                <button
                  type="button"
                  onClick={handleResend}
                  className="text-sm text-primary hover:underline"
                >
                  Send again
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
