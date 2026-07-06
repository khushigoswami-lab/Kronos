import { z } from "zod";
import { meetingDays } from "@/lib/validations/chapter";

export const MEMBER_BANDS = [
  { id: "30-40", label: "30–40 members", upperBound: 40 },
  { id: "40-50", label: "40–50 members", upperBound: 50 },
  { id: "50-60", label: "50–60 members", upperBound: 60 },
  { id: "60-70", label: "60–70 members", upperBound: 70 },
  { id: "70-80", label: "70–80 members", upperBound: 80 },
  { id: "80-90", label: "80–90 members", upperBound: 90 },
  { id: "90-100", label: "90–100 members", upperBound: 100 },
  { id: "100-110", label: "100–110 members", upperBound: 110 },
  { id: "110-120", label: "110–120 members", upperBound: 120 },
  { id: "120-130", label: "120–130 members", upperBound: 130 },
  { id: "130-140", label: "130–140 members", upperBound: 140 },
  { id: "140-150", label: "140–150 members", upperBound: 150 },
  { id: "150-200", label: "150–200 members", upperBound: 200 },
] as const;

const memberBandIds = MEMBER_BANDS.map((b) => b.id) as [string, ...string[]];

export const signupSchema = z
  .object({
    memberBandId: z.enum(memberBandIds, {
      message: "Choose a member band",
    }),
    chapterName: z
      .string()
      .min(3, "Chapter name must be at least 3 characters")
      .max(100, "Chapter name must be less than 100 characters"),
    adminEmail: z
      .string()
      .min(1, "Email is required")
      .email("Please enter a valid email address"),
    meetingDay: z.enum(meetingDays, {
      message: "Choose a meeting day",
    }),
    adminFirstName: z.string().min(1, "First name is required"),
    adminLastName: z.string().min(1, "Last name is required"),
    password: z.string().min(8, "Password must be at least 8 characters"),
    confirmPassword: z.string().min(1, "Please confirm your password"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords don't match",
    path: ["confirmPassword"],
  });

export type SignupInput = z.infer<typeof signupSchema>;

export function memberBandUpperBound(memberBandId: string): number {
  const band = MEMBER_BANDS.find((b) => b.id === memberBandId);
  if (!band) {
    throw new Error(`Unknown member band: ${memberBandId}`);
  }
  return band.upperBound;
}
