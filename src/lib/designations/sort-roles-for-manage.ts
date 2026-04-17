import { sortRolesForManage as _sortRolesForManage } from "./sort-roles-for-manage.mjs";

export function sortRolesForManage<R extends { name: string; isActive: boolean }>(roles: readonly R[]): R[] {
  return _sortRolesForManage(roles as unknown as R[]) as R[];
}
