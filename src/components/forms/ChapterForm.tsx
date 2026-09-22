"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2 } from "lucide-react";
import { selectableMeetingDays } from "@/lib/validations/chapter";
import { MEMBER_BANDS } from "@/lib/validations/member-bands";

const chapterFormBaseSchema = z.object({
  name: z.string().min(3, "Name must be at least 3 characters"),
  membershipFee: z.number().min(0, "Fee cannot be negative"),
  currency: z.enum(["USD", "INR", "GBP", "EUR", "AUD", "CAD"]),
  timezone: z.string().min(1, "Timezone is required"),
  meetingDay: z.enum(selectableMeetingDays),
  memberBandId: z.string().optional(),
});

const chapterFormCreateSchema = chapterFormBaseSchema.extend({
  memberBandId: z.enum(
    MEMBER_BANDS.map((b) => b.id) as [string, ...string[]],
    { message: "Choose a member band" },
  ),
});

type ChapterFormData = z.infer<typeof chapterFormBaseSchema>;

interface ChapterFormProps {
  defaultValues?: Partial<ChapterFormData>;
  onSubmit: (data: ChapterFormData) => void;
  isLoading?: boolean;
  submitLabel?: string;
  /** When true (create flow), member band is required and sets seatCeiling. */
  requireMemberBand?: boolean;
}

const currencies = [
  { value: "USD", label: "USD - US Dollar" },
  { value: "INR", label: "INR - Indian Rupee" },
  { value: "GBP", label: "GBP - British Pound" },
  { value: "EUR", label: "EUR - Euro" },
  { value: "AUD", label: "AUD - Australian Dollar" },
  { value: "CAD", label: "CAD - Canadian Dollar" },
];

const timezones = [
  { value: "UTC", label: "UTC" },
  { value: "America/New_York", label: "Eastern Time (US)" },
  { value: "America/Chicago", label: "Central Time (US)" },
  { value: "America/Denver", label: "Mountain Time (US)" },
  { value: "America/Los_Angeles", label: "Pacific Time (US)" },
  { value: "Europe/London", label: "London (GMT)" },
  { value: "Europe/Paris", label: "Paris (CET)" },
  { value: "Asia/Kolkata", label: "India (IST)" },
  { value: "Asia/Singapore", label: "Singapore" },
  { value: "Australia/Sydney", label: "Sydney (AEST)" },
];

const meetingDayLabels: Record<(typeof selectableMeetingDays)[number], string> = {
  TUESDAY: "Tuesday",
  WEDNESDAY: "Wednesday",
  THURSDAY: "Thursday",
  FRIDAY: "Friday",
};

export function ChapterForm({
  defaultValues,
  onSubmit,
  isLoading = false,
  submitLabel = "Save",
  requireMemberBand = false,
}: ChapterFormProps) {
  const schema = requireMemberBand ? chapterFormCreateSchema : chapterFormBaseSchema;

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<ChapterFormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: defaultValues?.name || "",
      membershipFee: defaultValues?.membershipFee || 0,
      currency: defaultValues?.currency || "USD",
      timezone: defaultValues?.timezone || "UTC",
      meetingDay: defaultValues?.meetingDay || "WEDNESDAY",
      memberBandId: defaultValues?.memberBandId || "",
    },
  });

  const currency = watch("currency");
  const timezone = watch("timezone");
  const meetingDay = watch("meetingDay");
  const memberBandId = watch("memberBandId");

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="name">Chapter Name</Label>
        <Input
          id="name"
          placeholder="e.g., Downtown Business Network"
          {...register("name")}
        />
        {errors.name && (
          <p className="text-sm text-destructive">{errors.name.message}</p>
        )}
      </div>

      {requireMemberBand && (
        <div className="space-y-2">
          <Label htmlFor="memberBandId">Member Band (seat limit)</Label>
          <Select
            value={memberBandId || undefined}
            onValueChange={(value) => setValue("memberBandId", value, { shouldValidate: true })}
          >
            <SelectTrigger>
              <SelectValue placeholder="Select member band" />
            </SelectTrigger>
            <SelectContent>
              {MEMBER_BANDS.map((band) => (
                <SelectItem key={band.id} value={band.id}>
                  {band.label} (ceiling {band.upperBound})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors.memberBandId && (
            <p className="text-sm text-destructive">{errors.memberBandId.message}</p>
          )}
          <p className="text-xs text-muted-foreground">
            Sets the chapter seat ceiling. Overflow past this band prompts payment for remaining seats.
          </p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="membershipFee">Membership Fee</Label>
          <Input
            id="membershipFee"
            type="number"
            min="0"
            step="0.01"
            placeholder="0.00"
            {...register("membershipFee", { valueAsNumber: true })}
          />
          {errors.membershipFee && (
            <p className="text-sm text-destructive">{errors.membershipFee.message}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="currency">Currency</Label>
          <Select
            value={currency}
            onValueChange={(value) => setValue("currency", value as ChapterFormData["currency"])}
          >
            <SelectTrigger>
              <SelectValue placeholder="Select currency" />
            </SelectTrigger>
            <SelectContent>
              {currencies.map((c) => (
                <SelectItem key={c.value} value={c.value}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors.currency && (
            <p className="text-sm text-destructive">{errors.currency.message}</p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="timezone">Timezone</Label>
          <Select
            value={timezone}
            onValueChange={(value) => setValue("timezone", value)}
          >
            <SelectTrigger>
              <SelectValue placeholder="Select timezone" />
            </SelectTrigger>
            <SelectContent>
              {timezones.map((tz) => (
                <SelectItem key={tz.value} value={tz.value}>
                  {tz.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors.timezone && (
            <p className="text-sm text-destructive">{errors.timezone.message}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="meetingDay">Meeting Day</Label>
          <Select
            value={meetingDay}
            onValueChange={(value) => setValue("meetingDay", value as ChapterFormData["meetingDay"])}
          >
            <SelectTrigger>
              <SelectValue placeholder="Select meeting day" />
            </SelectTrigger>
            <SelectContent>
              {selectableMeetingDays.map((day) => (
                <SelectItem key={day} value={day}>
                  {meetingDayLabels[day]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors.meetingDay && (
            <p className="text-sm text-destructive">{errors.meetingDay.message}</p>
          )}
        </div>
      </div>

      <div className="flex justify-end pt-4">
        <Button type="submit" disabled={isLoading}>
          {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
