/**
 * K3.1: a role holder whose member is no longer ACTIVE in BNI (departed or on
 * leave). The Assignments page labels these "Inactive in BNI". The server
 * keeps such a row readonly (it can be removed or replaced, never edited),
 * so the page locks its sub-role title too.
 *
 * `status` is absent on responses from older servers; treat that as active so
 * nothing is wrongly locked.
 */
export function isMemberInactive(status: string | null | undefined): boolean {
  return typeof status === "string" && status !== "ACTIVE";
}
