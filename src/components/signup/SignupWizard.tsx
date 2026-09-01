"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, Controller, type Path } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, FileText } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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

const STEPS = [
  "License & pack details",
  "Chapter & admin email",
  "Meeting day",
  "Leadership team",
  "Admin details",
] as const;

const STEP_FIELDS: Path<SignupInput>[][] = [
  ["memberBandId"],
  ["chapterName", "adminEmail"],
  ["meetingDay"],
  ["skipLtSetup", "ltRoleCount"],
  ["adminFirstName", "adminLastName", "password", "confirmPassword"],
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

export function SignupWizard() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [emailStatus, setEmailStatus] = useState<EmailStatus>("idle");

  const form = useForm<SignupInput>({
    resolver: zodResolver(signupSchema),
    defaultValues: {
      memberBandId: undefined,
      chapterName: "",
      adminEmail: "",
      meetingDay: undefined,
      skipLtSetup: false,
      ltRoleCount: undefined,
      adminFirstName: "",
      adminLastName: "",
      password: "",
      confirmPassword: "",
    },
  });

  const {
    register,
    control,
    watch,
    trigger,
    setError,
    setValue,
    handleSubmit,
    formState: { errors },
  } = form;

  const skipLtSetup = watch("skipLtSetup");

  async function checkEmail() {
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
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }

  function goBack() {
    setStep((s) => Math.max(s - 1, 0));
  }

  async function onSubmit(data: SignupInput) {
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const response = await fetch("/api/public/signup/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        setSubmitError(body.error || "Something went wrong. Please try again.");
        return;
      }
      const body = await response.json();
      router.push(`/onboarding/purchase?chapterId=${body.data.chapterId}`);
    } catch {
      setSubmitError("Something went wrong. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  const selectedBandId = watch("memberBandId");
  const selectedBand = MEMBER_BANDS.find((band) => band.id === selectedBandId);

  return (
    <Card className="mx-auto w-full max-w-2xl">
      <CardHeader>
        <Progress value={((step + 1) / STEPS.length) * 100} />
        <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Step {step + 1} of {STEPS.length}
        </p>
        <CardTitle className="text-2xl">{STEPS[step]}</CardTitle>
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

              <div className="rounded-lg border border-border/80 bg-muted/30 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-foreground font-semibold text-sm">
                  <FileText className="h-4 w-4 text-primary" />
                  <span>Terms &amp; Conditions</span>
                </div>
                <ul className="space-y-1.5 text-xs text-muted-foreground">
                  <li className="flex items-start gap-2">
                    <span className="text-primary font-bold">•</span>
                    <span><strong>Training Included:</strong> Complete operational training is provided for chapter administrators and leadership team.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-primary font-bold">•</span>
                    <span><strong>Initial Setup:</strong> Dedicated setup assistance will incur an initial setup fee.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-primary font-bold">•</span>
                    <span><strong>Meeting Setup Support:</strong> Live meeting setup support will be additionally charged at ₹3,000.</span>
                  </li>
                </ul>
              </div>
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
              <div className="space-y-2">
                <Label htmlFor="ltRoleCount">Number of LT roles</Label>
                <Input
                  id="ltRoleCount"
                  type="number"
                  min={0}
                  step={1}
                  disabled={skipLtSetup}
                  {...register("ltRoleCount", {
                    setValueAs: (value) => {
                      if (value === "" || value === undefined || value === null) {
                        return undefined;
                      }
                      return Number(value);
                    },
                  })}
                />
                <p className="text-sm text-muted-foreground">
                  How many leadership team roles should we set up now? You can add
                  more later from role management.
                </p>
                {errors.ltRoleCount && (
                  <p className="text-sm text-destructive">{errors.ltRoleCount.message}</p>
                )}
              </div>

              <div className="flex items-start gap-3 rounded-md border border-border bg-muted/40 px-4 py-3">
                <Controller
                  control={control}
                  name="skipLtSetup"
                  render={({ field }) => (
                    <Checkbox
                      id="skipLtSetup"
                      checked={field.value}
                      onCheckedChange={(checked) => {
                        const skip = checked === true;
                        field.onChange(skip);
                        if (skip) {
                          setValue("ltRoleCount", undefined, { shouldValidate: true });
                        }
                      }}
                    />
                  )}
                />
                <div className="space-y-1">
                  <Label htmlFor="skipLtSetup" className="cursor-pointer">
                    Skip LT setup for later
                  </Label>
                  <p className="text-sm text-muted-foreground">
                    Your chapter will still be created, but no LT roles will be
                    seeded until you configure them later.
                  </p>
                </div>
              </div>
            </>
          )}

          {step === 4 && (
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

              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <Input id="password" type="password" autoComplete="new-password" {...register("password")} />
                {errors.password && (
                  <p className="text-sm text-destructive">{errors.password.message}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="confirmPassword">Confirm password</Label>
                <Input
                  id="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  {...register("confirmPassword")}
                />
                {errors.confirmPassword && (
                  <p className="text-sm text-destructive">{errors.confirmPassword.message}</p>
                )}
              </div>
            </>
          )}

          {submitError && (
            <p role="alert" className="text-sm text-destructive">
              {submitError}
            </p>
          )}
        </CardContent>

        <CardFooter className="flex justify-between">
          <Button type="button" variant="outline" onClick={goBack} disabled={step === 0 || isSubmitting}>
            Back
          </Button>
          {step < STEPS.length - 1 ? (
            <Button type="button" onClick={goNext}>
              Continue
            </Button>
          ) : (
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              Create account
            </Button>
          )}
        </CardFooter>
      </form>
    </Card>
  );
}
