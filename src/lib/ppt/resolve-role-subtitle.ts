import { resolveRoleSubtitle as _resolveRoleSubtitle } from "./resolve-role-subtitle.mjs";

export function resolveRoleSubtitle(roleName: string, subRoleTitle: string | null | undefined): string {
  return _resolveRoleSubtitle(roleName, subRoleTitle) as string;
}
