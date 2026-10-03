import type { RoleDefaultDraft } from "./role-default-validation";

export type RoleDefaultSnapshot = RoleDefaultDraft & {
  versionId: string;
  versionNumber: number;
  createdAt: string;
  sourceKind: string;
  sourceReference: string | null;
  manifestHash: string;
};

export type PublishRoleDefaultsInput = RoleDefaultDraft & { baseVersionId: string };

export type RoleDefaultChanges = { added: string[]; removed: string[]; disabled: string[]; changed: string[] };

export function reviewRoleDefaultChanges(previous: RoleDefaultDraft, next: RoleDefaultDraft): RoleDefaultChanges {
  const oldRoles = new Map(previous.templates.map((role) => [role.slug, role]));
  const newRoles = new Map(next.templates.map((role) => [role.slug, role]));
  return {
    added: next.templates.filter((role) => !oldRoles.has(role.slug)).map((role) => role.name),
    removed: previous.templates.filter((role) => !newRoles.has(role.slug)).map((role) => role.name),
    disabled: next.templates.filter((role) => oldRoles.get(role.slug)?.isEnabled && !role.isEnabled).map((role) => role.name),
    changed: next.templates.filter((role) => oldRoles.has(role.slug) && JSON.stringify(oldRoles.get(role.slug)) !== JSON.stringify(role)).map((role) => role.name),
  };
}
