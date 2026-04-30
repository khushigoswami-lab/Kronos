import { z } from "zod";
import { masterLayoutDocumentSchema } from "@/lib/ppt/master-layout";
import { TEMPLATE_KEYS } from "@/lib/ppt/template-slots";

// Validation schemas for the /api/master-layout endpoints.
// Document body validation reuses the canonical Zod schema in
// src/lib/ppt/master-layout.ts so server and client agree on shape.

const nameSchema = z
  .string()
  .min(1, "Name is required")
  .max(120, "Name must be 120 characters or fewer");

const descriptionSchema = z.string().max(500, "Description too long").optional();

export const createMasterLayoutSchema = z
  .object({
    name: nameSchema,
    description: descriptionSchema,
    templateKey: z.enum(TEMPLATE_KEYS).optional(),
    document: masterLayoutDocumentSchema.optional(),
  })
  .refine((d) => d.document !== undefined || d.templateKey !== undefined, {
    message: "Either templateKey (to seed from factory) or document is required",
    path: ["templateKey"],
  });

export const updateMasterLayoutSchema = z
  .object({
    name: nameSchema.optional(),
    description: descriptionSchema,
    document: masterLayoutDocumentSchema.optional(),
    isArchived: z.boolean().optional(),
    expectedUpdatedAt: z.string().datetime().optional(),
  })
  .refine(
    (d) =>
      d.name !== undefined ||
      d.description !== undefined ||
      d.document !== undefined ||
      d.isArchived !== undefined,
    { message: "No update fields supplied" },
  );

export type CreateMasterLayoutInput = z.infer<typeof createMasterLayoutSchema>;
export type UpdateMasterLayoutInput = z.infer<typeof updateMasterLayoutSchema>;
