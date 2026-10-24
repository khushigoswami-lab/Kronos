"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, Controller, type Path } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Eye, EyeOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { selectableMeetingDays } from "@/lib/validations/chapter";
import { signupSchema, signupFieldsSchema, MEMBER_BANDS, type SignupInput } from "@/lib/validations/signup";

/** Exported for unit tests — LT setup is deferred to Roles after signup. */
export const SIGNUP_WIZARD_STEPS = [
  "License & pack details",
  "Chapter & admin email",
  "Meeting day",
  "Admin details",
] as const;

const STEP_FIELDS: Path<SignupInput>[][] = [
  ["memberBandId"],
  ["chapterName", "adminEmail"],
  ["meetingDay"],
  ["adminFirstName", "adminLastName"],
];

const MEETING_DAY_LABELS: Record<string, string> = {
  SUNDAY: "Sunday",
  MONDAY: "Monday",
  TUESDAY: "Tuesday",
  WEDNESDAY: "Wednesday",
  THURSDAY: "Thursday",
  FRIDAY: "Friday",
  SATURDAY: "Saturday",
};

type EmailStatus = "idle" | "checking" | "available" | "taken";
const ACTIVE_ATTEMPT_KEY = "bni.signup.activeAttempt";
const requestStorageKey = (id: string) => `bni.signup.creationRequest.${id}`;
const UUID = /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const unavailableAttemptCodes = new Set(["ATTEMPT_INVALID", "ATTEMPT_EXPIRED", "ATTEMPT_REVOKED"]);

export function SignupWizard() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [emailStatus, setEmailStatus] = useState<EmailStatus>("idle");
  const [attemptUnavailable, setAttemptUnavailable] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const form = useForm<SignupInput>({
    resolver: zodResolver(signupSchema),
    defaultValues: {
      memberBandId: undefined,
      chapterName: "",
      adminEmail: "",
      meetingDay: undefined,
      // LT setup removed from the wizard — defer to Roles after signup.
      skipLtSetup: true,
      ltRoleCount: undefined,
      adminFirstName: "",
      adminLastName: "",
    },
  });

  const {
    register,
    control,
    watch,
    trigger,
    setError,
    handleSubmit,
    formState: { errors },
  } = form;

  async function checkEmail() {
    // A lost create response may already have created this email. Its receipt
    // must decide a remembered attempt's replay before duplicate-email checks.
    try { if (sessionStorage.getItem(ACTIVE_ATTEMPT_KEY)) { setEmailStatus("idle"); return; } } catch { /* Final submit fails closed if storage is unavailable. */ }
    const email = form.getValues("adminEmail");
    const parsed = signupFieldsSchema.shape.adminEmail.safeParse(email);
    if (!parsed.success) return;

    setEmailStatus("checking");
    try {
      const response = await fetch(
        `/api/public/signup/check-email?email=${encodeURIComponent(email)}`
      );
      const body = await response.json();
      if (body.available) {
        setEmailStatus("available");
      } else {
        setEmailStatus("taken");
        setError("adminEmail", {
          message: "An account with this email already exists.",
        });
      }
    } catch {
      setEmailStatus("idle");
    }
  }

  async function goNext() {
    const valid = await trigger(STEP_FIELDS[step]);
    if (!valid) return;
    if (step === 1 && emailStatus === "taken") return;
    setStep((s) => Math.min(s + 1, SIGNUP_WIZARD_STEPS.length - 1));
  }

  function goBack() {
    setStep((s) => Math.max(s - 1, 0));
  }

  async function onSubmit(data: SignupInput) {
    // A fresh persisted-attempt checkout needs a user-chosen credential. A
    // response-loss replay already has a stable attempt/request receipt, so it
    // must not require the browser to retain or re-enter that secret.
    const rememberedAttemptId = sessionStorage.getItem(ACTIVE_ATTEMPT_KEY);
    if (!rememberedAttemptId && (!data.password || !data.confirmPassword)) {
      setError("password", { message: "Choose a password for your administrator account." });
      setError("confirmPassword", { message: "Confirm your password." });
      return;
    }
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const bootstrap = await fetch("/api/public/signup/attempt", {
        method: "POST",
        headers: rememberedAttemptId ? { "x-onboarding-attempt-id": rememberedAttemptId } : {},
      });
      const session = await bootstrap.json().catch(() => ({}));
      if (!bootstrap.ok) {
        setAttemptUnavailable(unavailableAttemptCodes.has(session.code));
        setSubmitError(session.error || "Signup session could not be prepared. Please retry.");
        return;
      }
      const attemptId = session.data?.attemptId;
      if (typeof attemptId !== "string" || !UUID.test(attemptId) || (rememberedAttemptId !== null && rememberedAttemptId !== attemptId)) throw new Error("Invalid signup continuity");
      sessionStorage.setItem(ACTIVE_ATTEMPT_KEY, attemptId);
      const key = requestStorageKey(attemptId);
      const creationRequestId = sessionStorage.getItem(key) ?? crypto.randomUUID();
      if (!UUID.test(creationRequestId)) throw new Error("Saved signup request is invalid");
      sessionStorage.setItem(key, creationRequestId);
      const response = await fetch("/api/public/signup/checkout", {
        method: "POST",
        headers: { "content-type": "application/json", "x-onboarding-attempt-id": attemptId },
        body: JSON.stringify({ ...data, creationRequestId }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        setAttemptUnavailable(unavailableAttemptCodes.has(body.code));
        setSubmitError(body.error || "Something went wrong. Please try again.");
        return;
      }
      const body = await response.json();
      router.push(body.data.completed === true ? "/login" : `/onboarding/purchase?chapterId=${body.data.chapterId}`);
    } catch {
      setSubmitError("Something went wrong. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function restartSignupSession() {
    setIsSubmitting(true);
    try {
      const remembered = sessionStorage.getItem(ACTIVE_ATTEMPT_KEY);
      const response = await fetch("/api/public/signup/attempt", { method: "DELETE" });
      if (!response.ok) throw new Error("Restart failed");
      if (remembered) sessionStorage.removeItem(requestStorageKey(remembered));
      sessionStorage.removeItem(ACTIVE_ATTEMPT_KEY);
      setAttemptUnavailable(false);
      setSubmitError(null);
    } catch {
      setSubmitError("Signup could not be restarted. Your saved request is retained; please retry.");
    } finally { setIsSubmitting(false); }
  }

  const selectedBandId = watch("memberBandId");
  const selectedBand = MEMBER_BANDS.find((band) => band.id === selectedBandId);

  return (
    <Card className="mx-auto w-full max-w-2xl">
      <CardHeader>
        <Progress value={((step + 1) / SIGNUP_WIZARD_STEPS.length) * 100} />
        <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Step {step + 1} of {SIGNUP_WIZARD_STEPS.length}
        </p>
        <CardTitle className="text-2xl">{SIGNUP_WIZARD_STEPS[step]}</CardTitle>
        {step === 0 && (
          <CardDescription>
            Choose the member band your chapter fits today — this sets your
            account&apos;s member limit. You can pick add-on modules after your
            account is set up.
          </CardDescription>
        )}
      </CardHeader>

      <form onSubmit={handleSubmit(onSubmit)}>
        <CardContent className="space-y-6">
          {step === 0 && (
            <>
              <div className="space-y-2">
                <Label htmlFor="memberBandId">Member band</Label>
                <Controller
                  control={control}
                  name="memberBandId"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="memberBandId">
                        <SelectValue placeholder="Choose your chapter's member band" />
                      </SelectTrigger>
                      <SelectContent>
                        {MEMBER_BANDS.map((band) => (
                          <SelectItem key={band.id} value={band.id}>
                            {band.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                {errors.memberBandId && (
                  <p className="text-sm text-destructive">{errors.memberBandId.message}</p>
                )}
              </div>

              {selectedBand && (
                <div className="rounded-md border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
                  Your account will support up to{" "}
                  <span className="font-medium text-foreground">
                    {selectedBand.upperBound} members
                  </span>
                  .
                </div>
              )}
            </>
          )}

          {step === 1 && (
            <>
              <div className="space-y-2">
                <Label htmlFor="chapterName">Chapter name</Label>
                <Input id="chapterName" {...register("chapterName")} />
                {errors.chapterName && (
                  <p className="text-sm text-destructive">{errors.chapterName.message}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="adminEmail">Admin email</Label>
                <Input
                  id="adminEmail"
                  type="email"
                  autoComplete="email"
                  {...register("adminEmail", { onBlur: checkEmail })}
                />
                <p className="text-sm text-muted-foreground">
                  This is your login email — you&apos;ll use it to sign in and
                  manage your account. It can&apos;t be changed later, so make
                  sure it&apos;s one you&apos;ll keep using.
                </p>
                {emailStatus === "checking" && (
                  <p className="text-sm text-muted-foreground">Checking availability…</p>
                )}
                {emailStatus === "available" && !errors.adminEmail && (
                  <p className="text-sm text-status-success-text">This email is available.</p>
                )}
                {errors.adminEmail && (
                  <p className="text-sm text-destructive">{errors.adminEmail.message}</p>
                )}
              </div>
            </>
          )}

          {step === 2 && (
            <div className="space-y-2">
              <Label htmlFor="meetingDay">Meeting day</Label>
              <Controller
                control={control}
                name="meetingDay"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="meetingDay">
                      <SelectValue placeholder="Choose a meeting day" />
                    </SelectTrigger>
                    <SelectContent>
                      {selectableMeetingDays.map((day) => (
                        <SelectItem key={day} value={day}>
                          {MEETING_DAY_LABELS[day]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.meetingDay && (
                <p className="text-sm text-destructive">{errors.meetingDay.message}</p>
              )}
            </div>
          )}

          {step === 3 && (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="adminFirstName">First name</Label>
                  <Input id="adminFirstName" {...register("adminFirstName")} />
                  {errors.adminFirstName && (
                    <p className="text-sm text-destructive">{errors.adminFirstName.message}</p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="adminLastName">Last name</Label>
                  <Input id="adminLastName" {...register("adminLastName")} />
                  {errors.adminLastName && (
                    <p className="text-sm text-destructive">{errors.adminLastName.message}</p>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="password">Password</Label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      className="pr-10"
                      {...register("password", { setValueAs: (value) => value === "" ? undefined : value })}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors focus:outline-none"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  {errors.password && (
                    <p className="text-sm text-destructive">{errors.password.message}</p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirmPassword">Confirm password</Label>
                  <div className="relative">
                    <Input
                      id="confirmPassword"
                      type={showConfirmPassword ? "text" : "password"}
                      autoComplete="new-password"
                      className="pr-10"
                      {...register("confirmPassword", { setValueAs: (value) => value === "" ? undefined : value })}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors focus:outline-none"
                      aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  {errors.confirmPassword && (
                    <p className="text-sm text-destructive">{errors.confirmPassword.message}</p>
                  )}
                </div>
              </div>
            </>
          )}

          {submitError && (
            <p role="alert" className="text-sm text-destructive">
              {submitError}
            </p>
          )}
          {attemptUnavailable && (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">Restart clears this browser&apos;s signup session. Any account already created remains available through sign in.</p>
              <Button type="button" variant="outline" disabled={isSubmitting} onClick={restartSignupSession}>Restart signup session</Button>
            </div>
          )}
        </CardContent>

        <CardFooter className="flex justify-between">
          <Button type="button" variant="outline" onClick={goBack} disabled={step === 0 || isSubmitting}>
            Back
          </Button>
          {step < SIGNUP_WIZARD_STEPS.length - 1 ? (
            <Button type="button" onClick={goNext}>
              Continue
            </Button>
          ) : (
            // type="button" (not submit): when Continue swaps to this control under the
            // same click, a type=submit would fire empty-field validation immediately.
            <Button
              type="button"
              disabled={isSubmitting}
              onClick={handleSubmit(onSubmit)}
            >
              {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              Create account
            </Button>
          )}
        </CardFooter>
      </form>
    </Card>
  );
}
