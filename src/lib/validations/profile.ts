import { z } from "zod";

// Member photo and company logo are REPLACE-ONLY (owner decision): a member
// may upload or replace them but never remove them. Old or buggy clients may
// still send "" or null; that is not an error, it is simply treated as "not
// provided" (the key is dropped) so it can never clear an approved image.
//
// The cast keeps the inferred input AND output type at `string | undefined`
// (a preprocess pipe would widen the input to `unknown` and break the
// react-hook-form resolver typing); runtime still accepts "" and null.
const replaceOnlyMediaUrl = z.preprocess(
  (value) => (value === "" || value === null ? undefined : value),
  z.string().optional(),
) as unknown as z.ZodOptional<z.ZodString>;

// Schema for the public profile form submission.
//
// Note: a `.refine()` at the bottom enforces "Product video XOR Product
// photos" — a profile populates either a video or a non-empty photos
// array, never both (Sasha 2026-05-01). The DB has a matching CHECK
// constraint as a last line of defence.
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

  // BNI Asks & Gives — three short networking statements stated at every
  // BNI meeting. Capped at 200 chars so the form treats them as one-liners.
  specificAsk: z.string().max(200, "Max 200 characters").optional(),
  generalAsk: z.string().max(200, "Max 200 characters").optional(),
  specificGive: z.string().max(200, "Max 200 characters").optional(),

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
  // Replace-only (owner decision): "" / null never clear an approved photo or
  // logo, so they are turned into undefined and the key is dropped.
  memberPhotoUrl: replaceOnlyMediaUrl,
  companyLogoUrl: replaceOnlyMediaUrl,
  // New full-form clients use null/[] to explicitly clear approved media.
  // Omitted fields remain valid for legacy clients and mean "preserve".
  productServiceVideo: z.string().nullable().optional(),
  productPhotos: z.array(z.string()).nullable().optional(),

  // Photo crop positioning (PhotoPositioner). All NULL = render exactly like
  // before (centered, fit-cover, no zoom). X/Y are 0..1 source-image fractions
  // identifying the point that maps to the frame center; zoom is 1..5.
  photoCropX: z.number().min(0).max(1).optional(),
  photoCropY: z.number().min(0).max(1).optional(),
  photoCropZoom: z.number().min(1).max(5).optional(),

  // Personal Details
  dateOfBirth: z.string().optional(),
  gender: z.string().optional(),
  bloodGroup: z
    .enum(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"])
    .optional(),
  maritalStatus: z.enum(["Married", "Unmarried"]).optional(),
  hasChildren: z.boolean().optional(),
  childrenDetails: z.string().optional(),
  spouseDetails: z.string().optional(),

  // Residence Address
  residenceAddressLine1: z.string().optional(),
  residenceAddressLine2: z.string().optional(),
  residenceArea: z.string().optional(),
  residenceCity: z.string().optional(),
  residenceState: z.string().optional(),
  residenceCountry: z.string().optional(),
  residenceMapsLink: z.string().max(2048).optional(),
}).refine(
  (data) => {
    // Either-or: a non-empty video URL is set, OR a non-empty photos
    // array is set, OR neither — never both. NULL/empty string and
    // missing/empty array both count as "not set".
    const videoSet = !!(data.productServiceVideo && data.productServiceVideo.trim().length > 0);
    const photosSet = Array.isArray(data.productPhotos) && data.productPhotos.length > 0;
    return !(videoSet && photosSet);
  },
  {
    message:
      "Choose either a Product/Service video OR Product photos — not both.",
    path: ["productServiceVideo"],
  },
).transform((data) => {
  // zod 4 keeps a key whose preprocess returned undefined (photo/logo sent as
  // "" or null), as `{ memberPhotoUrl: undefined }`. The preservation layer
  // refuses undefined values (canonicalize() throws), which turned an old
  // client's empty photo into a 500. Drop undefined-valued keys so "dropped"
  // means the key is absent.
  return Object.fromEntries(
    Object.entries(data).filter(([, value]) => value !== undefined),
  ) as typeof data;
});

export type ProfileSubmissionInput = z.infer<typeof profileSubmissionSchema>;

// Schema for admin reviewing a submission
export const reviewSubmissionSchema = z.object({
  status: z.enum(["APPROVED", "REJECTED"]),
  reviewNote: z.string().optional(),
});

export type ReviewSubmissionInput = z.infer<typeof reviewSubmissionSchema>;
