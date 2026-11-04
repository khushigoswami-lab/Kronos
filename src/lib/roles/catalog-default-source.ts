import { createHash } from "node:crypto";
// Explicit .ts: src/lib/ also holds a twin role-defaults.mjs, and an extension-less import can pick either file.
import { DEFAULT_ROLES, type DefaultRole } from "../role-defaults.ts";
import { CANONICAL_DESIGNATION_TEMPLATES, SLIDE_SPEC_MAP } from "../ppt-slides";
import { roleDefaultDraftSchema, type RoleDefaultDraft } from "./role-default-validation";

/** Stored in RoleDefaultVersion.sourceKind (a plain string column: no enum, no migration). */
export const CATALOG_ROLE_DEFAULT_SOURCE_KIND = "CATALOG_STANDARD";
/** Stored in RoleDefaultVersion.sourceReference. */
export const CATALOG_ROLE_DEFAULT_SOURCE_REFERENCE = "role-catalog";

/**
 * Builds the defaults version 1 draft from the built-in role catalog (DEFAULT_ROLES) exactly as it stands: every
 * catalog role, enabled, in catalog order, with its slide links. No trim and no allow-list. The result goes through
 * the same validator as every published version, so a catalog the validator rejects throws instead of being stored.
 * Server only (node:crypto): never import this file from a component.
 */
export function buildCatalogRoleDefaultDraft(roles: readonly DefaultRole[] = DEFAULT_ROLES): RoleDefaultDraft {
  // The validator accepts zero roles; an immutable empty version 1 would leave every new chapter without roles.
  if (roles.length === 0) throw new Error("The role catalog is empty. No defaults version was built.");
  const templates = roles.map((role, index) => ({
    slug: role.slug,
    name: role.name,
    displayOrder: index + 1,
    isEnabled: true,
    allowMultiple: role.allowMultiple,
    frequency: role.frequency,
    displayMode: role.displayMode,
    // The same defaults the database applies to a role created without these fields (RoleDefinition.maxPerSlide 8, no page cap).
    maxPerSlide: role.maxPerSlide ?? 8,
    maxSlidePages: role.maxSlidePages ?? null,
    mappings: role.slideMappings.map((link) => ({
      slideKey: link.slideId,
      displayOrder: link.displayOrder,
      displayMode: role.displayMode,
      // The same fallback order the role editor uses (role-definition-mutations.ts saveMaps).
      templateKey: link.templateKey ?? SLIDE_SPEC_MAP.get(link.slideId)?.templateKey ?? CANONICAL_DESIGNATION_TEMPLATES[link.slideId],
    })),
  }));
  // Later versions must keep this value (publishRoleDefaults compares it), so it depends only on the catalog content.
  const sourceManifestHash = createHash("sha256").update(JSON.stringify(templates), "utf8").digest("hex");
  return roleDefaultDraftSchema.parse({ templates, blueprints: [], sourceManifestHash });
}
