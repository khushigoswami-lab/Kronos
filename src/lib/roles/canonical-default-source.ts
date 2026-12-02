import { roleDefaultDraftSchema, type RoleDefaultDraft } from "./role-default-validation";
import { createHash } from "node:crypto";

export const CANONICAL_ROLE_DEFAULT_SOURCE = {
  chapterId: "289a3115-e6a5-4836-af88-f85cf1afc58e",
  roleArtifactSha256: "fddaaf2e671717aa5cbf071301b423ac3cadf84cb5defea4bd8489b6b02afcea",
  mappingArtifactSha256: "d4b56a0bfbdccb407cac679be37763592d82d2dcd4965ff3e61df94ddf5958d9",
} as const;

type SourceRole = Omit<RoleDefaultDraft["templates"][number], "isEnabled" | "mappings"> & { isActive: boolean };
type SourceMapping = { roleSlug: string; sourceSlideKey: string; displayOrder: number; displayMode: string; sourceTemplateKey: string };

export function prepareCanonicalRoleDefaultDraft(roleJson: string, mappingJson: string): RoleDefaultDraft {
  const roleHash = createHash("sha256").update(roleJson, "utf8").digest("hex");
  const mappingHash = createHash("sha256").update(mappingJson, "utf8").digest("hex");
  if (roleHash !== CANONICAL_ROLE_DEFAULT_SOURCE.roleArtifactSha256 || mappingHash !== CANONICAL_ROLE_DEFAULT_SOURCE.mappingArtifactSha256) {
    throw new Error("Canonical source receipt mismatch; no defaults were imported");
  }
  const roleSource = JSON.parse(roleJson) as { roles: SourceRole[] };
  const mappingSource = JSON.parse(mappingJson) as { mappings: SourceMapping[] };
  return roleDefaultDraftSchema.parse({
    templates: roleSource.roles.map((role) => ({
      slug: role.slug, name: role.name, displayOrder: role.displayOrder,
      allowMultiple: role.allowMultiple, frequency: role.frequency, displayMode: role.displayMode,
      maxPerSlide: role.maxPerSlide, maxSlidePages: role.maxSlidePages, isEnabled: true,
      mappings: mappingSource.mappings.filter((mapping) => mapping.roleSlug === role.slug).map((mapping) => ({
        slideKey: mapping.sourceSlideKey, displayOrder: mapping.displayOrder, displayMode: mapping.displayMode, templateKey: mapping.sourceTemplateKey,
      })),
    })), blueprints: [], sourceManifestHash: "64dba0fd8c14fa20398820cc800c2eb51f7d2c2f03cf47e145606996db84ed07",
  });
}
