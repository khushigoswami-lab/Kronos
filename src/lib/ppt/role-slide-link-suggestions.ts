import type { RoleDefaultSnapshot } from "../roles/default-version-contract";
import type { RoleLinkMapping } from "./role-slide-link-contract";
import { SLIDE_SPEC_MAP, SLIDE_TEMPLATE_MAP } from "../ppt-slides";
import { isCompatibleDesignationTemplate } from "./designation-template-registry";
export type SuggestionRole = { id: string; name: string; slug: string; displayMode?: RoleLinkMapping["displayMode"]; defaultTemplateSlug: string | null; isActive: boolean; mappingRevision: number; updatedAt: string; mappings: (Omit<RoleLinkMapping, "templateKey"> & { templateKey: string | null })[] };
export type SuggestionSlide = { slideId: string; name: string; type: string; archived: boolean };
export type SlideOwner = { slideId: string; roleId: string; roleName: string };
export type SlideLinkCandidate = { slideId: string; label: string; templateKey: string | null; displayMode: RoleLinkMapping["displayMode"]; displayOrder: number; source: "current" | "consumed-default" | "active-default" | "name-match"; selected: boolean; owner: SlideOwner | null; needsTemplate: boolean; compatible: boolean };
export type SuggestedRoleLinks = { role: SuggestionRole; candidates: SlideLinkCandidate[]; defaultVersionId: string | null; skipped: boolean };
export function suggestRoleSlideLinks(input: { roles: SuggestionRole[]; slides: SuggestionSlide[]; owners: SlideOwner[]; consumed: RoleDefaultSnapshot | null; active: RoleDefaultSnapshot | null }): SuggestedRoleLinks[] {
  const persisted = new Map(input.slides.map((slide) => [slide.slideId, slide]));
  const ownership = new Map(input.owners.map((owner) => [owner.slideId, owner]));
  const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
  return input.roles.filter((role) => role.isActive).map((role) => {
    const candidate = (row: Omit<RoleLinkMapping, "templateKey"> & { templateKey: string | null }, source: SlideLinkCandidate["source"]): SlideLinkCandidate => {
      const slide = persisted.get(row.slideId);
      const type = slide?.type ?? SLIDE_SPEC_MAP.get(row.slideId)?.type;
      const owner = ownership.get(row.slideId);
      const competingOwner = owner && owner.roleId !== role.id ? owner : null;
      const compatible = type === "DESIGNATION" && !slide?.archived;
      const needsTemplate = !row.templateKey || !isCompatibleDesignationTemplate(row.templateKey, type ?? "", row.displayMode, row.slideId);
      return { ...row, source, label: slide?.name ?? SLIDE_SPEC_MAP.get(row.slideId)?.label ?? row.slideId,
        owner: competingOwner, compatible, needsTemplate,
        selected: (source === "consumed-default" || source === "active-default") && !competingOwner && compatible && !needsTemplate };
    };
    if (role.mappings.length) return { role, candidates: role.mappings.map((row) => candidate(row, "current")), defaultVersionId: null, skipped: false };
    const snapshot = role.defaultTemplateSlug ? input.consumed : input.active;
    const template = snapshot?.templates.find((entry) => entry.slug === (role.defaultTemplateSlug ?? role.slug) && (role.defaultTemplateSlug !== null || entry.isEnabled));
    if (template) return { role, defaultVersionId: snapshot!.versionId, skipped: template.mappings.length === 0,
      candidates: template.mappings.map(({ slideKey, ...row }) => candidate({ slideId: slideKey, ...row }, role.defaultTemplateSlug ? "consumed-default" : "active-default")) };
    const needles = [normalize(role.name), normalize(role.slug)].filter((value) => value.length >= 3);
    const candidates = input.slides.filter((slide) => slide.type === "DESIGNATION" && !slide.archived && needles.some((needle) => normalize(slide.name).includes(needle) || normalize(slide.slideId.replace(/^slide_\d+[a-z]?_/, "")).includes(needle)))
      .map((slide, index) => {
        const fallback = SLIDE_TEMPLATE_MAP[slide.slideId];
        const templateKey = fallback && isCompatibleDesignationTemplate(fallback, slide.type, role.displayMode ?? "COMPANY_INFO", slide.slideId) ? fallback : null;
        return candidate({ slideId: slide.slideId, templateKey, displayOrder: index, displayMode: role.displayMode ?? "COMPANY_INFO" }, "name-match");
      });
    return { role, candidates, defaultVersionId: null, skipped: candidates.length === 0 };
  });
}
