import { z } from "zod";
import { selectableMeetingDays } from "@/lib/validations/chapter";
import {
  MEMBER_BANDS,
  memberBandIdSchema,
  memberBandUpperBound,
} from "@/lib/validations/member-bands";

export { MEMBER_BANDS, memberBandUpperBound };

export const signupFieldsSchema = z.object({
  memberBandId: memberBandIdSchema,
  chapterName: z
    .string()
    .min(3, "Chapter name must be at least 3 characters")
    .max(100, "Chapter name must be less than 100 characters"),
  adminEmail: z
    .string()
    .min(1, "Email is required")
    .email("Please enter a valid email address"),
  meetingDay: z.enum(selectableMeetingDays, {
    message: "Choose a meeting day",
  }),
  skipLtSetup: z.boolean(),
  ltRoleCount: z.number().int().min(0, "LT role count cannot be negative").optional(),
  adminFirstName: z.string().min(1, "First name is required"),
  adminLastName: z.string().min(1, "Last name is required"),
  password: z.string().min(8, "Password must be at least 8 characters").optional(),
  confirmPassword: z.string().optional(),
});

export const signupSchema = signupFieldsSchema
  .refine((data) => !data.confirmPassword || data.password === data.confirmPassword, {
    message: "Passwords don't match",
    path: ["confirmPassword"],
  })
  .superRefine((data, ctx) => {
    if (!data.skipLtSetup && data.ltRoleCount === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Enter the number of LT roles",
        path: ["ltRoleCount"],
      });
    }
  });

export type SignupInput = z.infer<typeof signupSchema>;
