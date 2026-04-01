import { z } from "zod";

const addressSchema = z.object({
  line1: z.string().optional(),
  line2: z.string().optional(),
  area: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  country: z.string().optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
}).optional();

const spouseSchema = z.object({
  name: z.string().optional(),
  dob: z.string().optional(),
  anniversary: z.string().optional(),
}).optional();

const childSchema = z.object({
  name: z.string().min(1, "Child name is required"),
  dob: z.string().optional(),
});

const parentsSchema = z.object({
  motherName: z.string().optional(),
  motherDob: z.string().optional(),
  fatherName: z.string().optional(),
  fatherDob: z.string().optional(),
}).optional();

export const profileSubmissionSchema = z.object({
  // BNI Details
  displayFirstName: z.string().min(1, "Display first name is required").max(50),
  displayLastName: z.string().min(1, "Display last name is required").max(50),
  companyName: z.string().min(1, "Company name is required").max(100),
  phone: z.string().max(20).optional(),
  email: z.string().email().optional().or(z.literal("")),
  bniCategory: z.string().max(100).optional(),
  presentingCategory: z.string().min(1, "Presenting category is required").max(100),
  joinDate: z.string().optional(),
  productsServices: z.string().max(2000).optional(),
  businessDescription: z.string().max(2000).optional(),
  officeAddress: addressSchema,

  // File URLs (set by server after upload)
  photoUrl: z.string().optional(),
  companyLogoUrl: z.string().optional(),
  videoUrl: z.string().optional(),
  productPhotos: z.array(z.string()).max(8).optional(),

  // Personal Details
  dateOfBirth: z.string().optional(),
  maritalStatus: z.enum(["MARRIED", "UNMARRIED"]).optional(),
  spouse: spouseSchema,
  hasChildren: z.boolean().optional(),
  children: z.array(childSchema).optional(),
  hasParentsDetails: z.boolean().optional(),
  parents: parentsSchema,
  residenceAddress: addressSchema,
});

export type ProfileSubmissionInput = z.infer<typeof profileSubmissionSchema>;
