import { z } from "zod";
import { DESIGNATION_DISPLAY_MODES, isCompatibleDesignationTemplate } from "./designation-template-registry";
import { RoleSlideLinkError } from "./role-slide-link-preview";
const mapping = z.object({ slideId: z.string().min(1).max(200), templateKey: z.string().min(1), displayOrder: z.number().int().min(0), displayMode: z.enum(DESIGNATION_DISPLAY_MODES) }).strict();
export const proposedNewRoleSchema = z.object({
  metadata: z.object({ name: z.string().trim().min(1).max(100), allowMultiple: z.boolean(), frequency: z.enum(["WEEKLY", "MONTHLY", "TENURE"]), maxPerSlide: z.number().int().min(1).max(50).optional(), maxSlidePages: z.number().int().min(1).max(20).nullable().optional(), displayMode: z.enum(DESIGNATION_DISPLAY_MODES).optional() }).strict(),
  mappings: z.array(mapping).max(500), slideKey: z.string().min(1), templateKey: z.string().min(1),
}).strict().superRefine((input, ctx) => {
  if (new Set(input.mappings.map((row) => row.slideId)).size !== input.mappings.length) ctx.addIssue({ code: "custom", message: "A slide may appear only once." });
  for (const row of input.mappings) if (!isCompatibleDesignationTemplate(row.templateKey, "DESIGNATION", row.displayMode, row.slideId)) ctx.addIssue({ code: "custom", message: "Unsupported designation template." });
  if (!input.mappings.some((row) => row.slideId === input.slideKey && row.templateKey === input.templateKey)) ctx.addIssue({ code: "custom", message: "Choose an exact selected mapping." });
});
export type ProposedNewRole = z.infer<typeof proposedNewRoleSchema>;
export function validateNewRoleTemplatePreview(input: ProposedNewRole, routeKey: string, slides: { slideKey: string; slideType: string; isArchived: boolean }[], ownedMappings: { slideId: string }[]) {
  if (input.slideKey !== routeKey) throw new RoleSlideLinkError("Selected slide does not match this preview", 400);
  const available = new Map(slides.map((slide) => [slide.slideKey, slide]));
  for (const row of input.mappings) {
    const slide = available.get(row.slideId);
    if (!slide || slide.isArchived || slide.slideType !== "DESIGNATION") throw new RoleSlideLinkError("Designation slide not found", 404);
    if (ownedMappings.some((owner) => owner.slideId === row.slideId)) throw new RoleSlideLinkError("A selected slide is already linked to a role. Refresh and retry.", 409);
  }
  return input.templateKey;
}
