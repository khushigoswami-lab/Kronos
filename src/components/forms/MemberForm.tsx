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
import { CHAPTER_ROLES, CHAPTER_ROLE_LABELS, type ChapterRole } from "@/lib/validations/member";

const memberFormSchema = z.object({
  firstName: z.string().min(1, "First name is required"),
  lastName: z.string().min(1, "Last name is required"),
  email: z.string().email("Invalid email address"),
  company: z.string().min(1, "Company is required"),
  category: z.string().min(1, "Category is required"),
  joinDate: z.string().min(1, "Join date is required"),
  status: z.enum(["ACTIVE", "INACTIVE", "ON_LEAVE"]).optional(),
  chapterRole: z.enum(CHAPTER_ROLES).nullable().optional(),
});

type MemberFormData = z.infer<typeof memberFormSchema>;

interface MemberFormProps {
  defaultValues?: Partial<MemberFormData>;
  onSubmit: (data: MemberFormData) => void;
  isLoading?: boolean;
  submitLabel?: string;
  showStatus?: boolean;
}

const categories = [
  "Accountant",
  "Attorney",
  "Business Consultant",
  "Chiropractor",
  "Commercial Banker",
  "Digital Marketing",
  "Financial Advisor",
  "Graphic Designer",
  "Insurance Agent",
  "IT Services",
  "Mortgage Broker",
  "Photographer",
  "Real Estate Agent",
  "Web Developer",
  "Other",
];

export function MemberForm({
  defaultValues,
  onSubmit,
  isLoading = false,
  submitLabel = "Save",
  showStatus = false,
}: MemberFormProps) {
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<MemberFormData>({
    resolver: zodResolver(memberFormSchema),
    defaultValues: {
      firstName: defaultValues?.firstName || "",
      lastName: defaultValues?.lastName || "",
      email: defaultValues?.email || "",
      company: defaultValues?.company || "",
      category: defaultValues?.category || "",
      joinDate: defaultValues?.joinDate || new Date().toISOString().split("T")[0],
      status: defaultValues?.status || "ACTIVE",
      chapterRole: defaultValues?.chapterRole || null,
    },
  });

  const category = watch("category");
  const status = watch("status");
  const chapterRole = watch("chapterRole");

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="firstName">First Name</Label>
          <Input
            id="firstName"
            placeholder="John"
            {...register("firstName")}
          />
          {errors.firstName && (
            <p className="text-sm text-destructive">{errors.firstName.message}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="lastName">Last Name</Label>
          <Input
            id="lastName"
            placeholder="Doe"
            {...register("lastName")}
          />
          {errors.lastName && (
            <p className="text-sm text-destructive">{errors.lastName.message}</p>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          type="email"
          placeholder="john.doe@example.com"
          {...register("email")}
        />
        {errors.email && (
          <p className="text-sm text-destructive">{errors.email.message}</p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="company">Company</Label>
        <Input
          id="company"
          placeholder="Acme Inc."
          {...register("company")}
        />
        {errors.company && (
          <p className="text-sm text-destructive">{errors.company.message}</p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="category">Category</Label>
          <Select
            value={category}
            onValueChange={(value) => setValue("category", value)}
          >
            <SelectTrigger>
              <SelectValue placeholder="Select category" />
            </SelectTrigger>
            <SelectContent>
              {categories.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors.category && (
            <p className="text-sm text-destructive">{errors.category.message}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="joinDate">Join Date</Label>
          <Input
            id="joinDate"
            type="date"
            {...register("joinDate")}
          />
          {errors.joinDate && (
            <p className="text-sm text-destructive">{errors.joinDate.message}</p>
          )}
        </div>
      </div>

      {showStatus && (
        <div className="space-y-2">
          <Label htmlFor="chapterRole">Chapter Role</Label>
          <Select
            value={chapterRole || "NONE"}
            onValueChange={(value) =>
              setValue("chapterRole", value === "NONE" ? null : value as ChapterRole)
            }
          >
            <SelectTrigger>
              <SelectValue placeholder="Select role (optional)" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="NONE">No Role</SelectItem>
              {CHAPTER_ROLES.map((role) => (
                <SelectItem key={role} value={role}>
                  {CHAPTER_ROLE_LABELS[role]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {showStatus && (
        <div className="space-y-2">
          <Label htmlFor="status">Status</Label>
          <Select
            value={status}
            onValueChange={(value) =>
              setValue("status", value as MemberFormData["status"])
            }
          >
            <SelectTrigger>
              <SelectValue placeholder="Select status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ACTIVE">Active</SelectItem>
              <SelectItem value="INACTIVE">Inactive</SelectItem>
              <SelectItem value="ON_LEAVE">On Leave</SelectItem>
            </SelectContent>
          </Select>
          {errors.status && (
            <p className="text-sm text-destructive">{errors.status.message}</p>
          )}
        </div>
      )}

      <div className="flex justify-end pt-4">
        <Button type="submit" disabled={isLoading}>
          {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
