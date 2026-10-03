import { z } from "zod";
import { DESIGNATION_DISPLAY_MODES, DESIGNATION_TEMPLATE_KEYS, isCompatibleDesignationTemplate } from "../ppt/designation-template-registry";
import { SLIDE_SPEC_MAP } from "../ppt-slides";

const logicalKey = z.string().min(1).max(160).regex(/^[a-zA-Z0-9_][a-zA-Z0-9_-]*$/).refine(
  (value) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value),
  "Use a logical slide key, not a chapter-owned row UUID",
);
const name = z.string().min(1).max(160).refine((value) => value.trim().length > 0, "A name is required");

const mapping = z.object({
  slideKey: logicalKey,
  displayOrder: z.number().int().min(0),
  displayMode: z.enum(DESIGNATION_DISPLAY_MODES),
  templateKey: z.enum([...DESIGNATION_TEMPLATE_KEYS, "title_only"]),
}).strict();

const template = z.object({
  slug: z.string().min(1).max(160).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), name,
  displayOrder: z.number().int().min(0), isEnabled: z.boolean(), allowMultiple: z.boolean(),
  frequency: z.enum(["WEEKLY", "MONTHLY", "TENURE"]), displayMode: z.enum(DESIGNATION_DISPLAY_MODES),
  maxPerSlide: z.number().int().min(1).max(50), maxSlidePages: z.number().int().min(1).max(20).nullable(),
  mappings: z.array(mapping),
}).strict();

const blueprint = z.object({
  slideKey: logicalKey, name,
  type: z.literal("DESIGNATION"), displayOrder: z.number().int().min(0), config: z.object({}).strict(),
}).strict();

export const roleDefaultDraftSchema = z.object({
  templates: z.array(template), blueprints: z.array(blueprint), sourceManifestHash: z.string().regex(/^[a-f0-9]{64}$/),
}).strict().superRefine((draft, context) => {
  const issue = (path: (string | number)[], message: string) => context.addIssue({ code: "custom", path, message });
  const blueprints = new Set<string>();
  draft.blueprints.forEach((entry, index) => {
    if (blueprints.has(entry.slideKey)) issue(["blueprints", index, "slideKey"], "Duplicate blueprint key");
    if (SLIDE_SPEC_MAP.has(entry.slideKey)) issue(["blueprints", index, "slideKey"], "Catalog slides cannot be overridden by a blueprint");
    blueprints.add(entry.slideKey);
  });
  const slugs = new Set<string>();
  const slides = new Set<string>();
  draft.templates.forEach((role, roleIndex) => {
    if (slugs.has(role.slug)) issue(["templates", roleIndex, "slug"], "Duplicate role slug");
    slugs.add(role.slug);
    role.mappings.forEach((entry, mappingIndex) => {
      const path = ["templates", roleIndex, "mappings", mappingIndex, "slideKey"];
      if (slides.has(entry.slideKey)) issue(path, "A slide can belong to only one role");
      slides.add(entry.slideKey);
      const catalog = SLIDE_SPEC_MAP.get(entry.slideKey);
      if (!isCompatibleDesignationTemplate(entry.templateKey, catalog?.type ?? "DESIGNATION", entry.displayMode, entry.slideKey)) {
        issue(["templates", roleIndex, "mappings", mappingIndex, "templateKey"], "Template is not compatible with this designation slide");
      }
      if (catalog && catalog.type !== "DESIGNATION") issue(path, "Only designation slides can be linked to a role");
      if (!catalog && !blueprints.has(entry.slideKey)) issue(path, "Unknown slide requires a reviewed portable blueprint");
    });
  });
});
export type RoleDefaultDraft = z.infer<typeof roleDefaultDraftSchema>;
export const roleDefaultPublishSchema = roleDefaultDraftSchema.safeExtend({ baseVersionId: z.string().uuid() });
