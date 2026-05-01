import { z } from "zod";

// Schema for the public profile form submission
export const profileSubmissionSchema = z.object({
  // BNI Details
  displayFirstName: z.string().min(1, "First name is required"),
  displayLastName: z.string().min(1, "Last name is required"),
  companyName: z.string().min(1, "Company name is required"),
  phoneNumber: z.string().optional(),
  // Accept "" (from a blank input) as "not provided". Raw .email() rejects
  // "" with "Invalid email" and silently fails the entire submission, so we
  // union the empty-string literal with a validated email. The mapper
  // (profilePayload.ts) is responsible for normalizing "" → undefined before
  // the request goes out.
  email: z
    .union([z.literal(""), z.string().email("Invalid email")])
    .optional(),
  joinDate: z.string().optional(),
  bniCategory: z.string().optional(),
  presentingCategory: z.string().min(1, "Presenting category is required"),
  productsServices: z.string().optional(),
  businessDescription: z.string().optional(),

  // Office Address
  officeAddressLine1: z.string().optional(),
  officeAddressLine2: z.string().optional(),
  officeArea: z.string().optional(),
  officeCity: z.string().optional(),
  officeState: z.string().optional(),
  officeCountry: z.string().optional(),
  // Free-form Google Maps link or coords / Plus Code the member pasted.
  // We accept any non-empty string; the form parses for display but the
  // server stores it verbatim so a future Google URL change doesn't break
  // historical records. Cap at 2KB to keep zod-friendly and DB-friendly.
  officeMapsLink: z.string().max(2048).optional(),

  // Media URLs (set by upload handlers)
  memberPhotoUrl: z.string().optional(),
  companyLogoUrl: z.string().optional(),
  productServiceVideo: z.string().optional(),
  productPhotos: z.array(z.string()).optional(),

  // Photo crop positioning (PhotoPositioner). All NULL = render exactly like
  // before (centered, fit-cover, no zoom). X/Y are 0..1 source-image fractions
  // identifying the point that maps to the frame center; zoom is 1..5.
  photoCropX: z.number().min(0).max(1).optional(),
  photoCropY: z.number().min(0).max(1).optional(),
  photoCropZoom: z.number().min(1).max(5).optional(),

  // Personal Details
  dateOfBirth: z.string().optional(),
  maritalStatus: z.enum(["Married", "Unmarried"]).optional(),
  hasChildren: z.boolean().optional(),
  childrenDetails: z.string().optional(),
  hasParents: z.boolean().optional(),
  parentsDetails: z.string().optional(),
  spouseDetails: z.string().optional(),

  // Residence Address
  residenceAddressLine1: z.string().optional(),
  residenceAddressLine2: z.string().optional(),
  residenceArea: z.string().optional(),
  residenceCity: z.string().optional(),
  residenceState: z.string().optional(),
  residenceCountry: z.string().optional(),
  residenceMapsLink: z.string().max(2048).optional(),
});

export type ProfileSubmissionInput = z.infer<typeof profileSubmissionSchema>;

// Schema for admin reviewing a submission
export const reviewSubmissionSchema = z.object({
  status: z.enum(["APPROVED", "REJECTED"]),
  reviewNote: z.string().optional(),
});

export type ReviewSubmissionInput = z.infer<typeof reviewSubmissionSchema>;
