import { createHash } from "node:crypto";
import { roleDefaultDraftSchema, type RoleDefaultDraft } from "./role-default-validation";
const ordinal = (left: string, right: string) => left < right ? -1 : left > right ? 1 : 0;

// Order fields are policy; database row/input order is not. Parse first to reject
// hidden chapter content, then use a stable logical-key order for the receipt.
export function createRoleDefaultManifestHash(input: RoleDefaultDraft): string {
  const draft = roleDefaultDraftSchema.parse(input);
  const canonical = {
    templates: [...draft.templates].sort((a, b) => ordinal(a.slug, b.slug)).map((role) => ({
      ...role, mappings: [...role.mappings].sort((a, b) => ordinal(a.slideKey, b.slideKey)),
    })),
    blueprints: [...draft.blueprints].sort((a, b) => ordinal(a.slideKey, b.slideKey)),
    sourceManifestHash: draft.sourceManifestHash,
  };
  return createHash("sha256").update(JSON.stringify(canonical), "utf8").digest("hex");
}
