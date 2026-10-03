import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { MappingOperation } from "./role-slide-link-contract";
export class RoleSlideLinkError extends Error { constructor(message: string, public status: number, public details?: unknown) { super(message); } }
export type SlideLinkPreviewClaims = { actorUserId: string; chapterId: string; permissionRevision: string; consumedVersionId: string | null; activeFallbackVersionId: string | null; roles: { roleId: string; mappingRevision: number; updatedAt: string }[]; operationHash: string; expiresAt: number };
export const previewIdentity = (token: string) => createHash("sha256").update(token).digest("hex");
const ordinal = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
export function operationsHash(operations: MappingOperation[], confirmedRoleIds: string[]) {
  const rows = operations.map((entry) => ({ roleId: entry.roleId, expectedMappingRevision: entry.expectedMappingRevision, mode: entry.mode,
    mappings: entry.mappings.map((row) => ({ slideId: row.slideId, templateKey: row.templateKey, displayOrder: row.displayOrder, displayMode: row.displayMode })).sort((a, b) => ordinal(a.slideId, b.slideId)) })).sort((a, b) => ordinal(a.roleId, b.roleId));
  return createHash("sha256").update(JSON.stringify({ operations: rows, confirmedRoleIds: [...confirmedRoleIds].sort(ordinal) })).digest("hex");
}
const signingSecret = (secret?: string) => {
  const key = secret ?? process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!key) throw new RoleSlideLinkError("Preview signing is not configured. Contact the administrator.", 503);
  return key;
};
const claimsSchema = z.object({
  actorUserId: z.string().min(1), chapterId: z.string().min(1), permissionRevision: z.string().min(1),
  consumedVersionId: z.string().nullable(), activeFallbackVersionId: z.string().nullable(),
  roles: z.array(z.object({ roleId: z.string().min(1), mappingRevision: z.number().int().min(0), updatedAt: z.string().min(1) }).strict()).min(1).max(100).refine((roles) => new Set(roles.map((role) => role.roleId)).size === roles.length),
  operationHash: z.string().regex(/^[a-f0-9]{64}$/), expiresAt: z.number().int().positive(),
}).strict();
export function signSlideLinkPreview(claims: SlideLinkPreviewClaims, secret?: string) {
  const body = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `${body}.${createHmac("sha256", signingSecret(secret)).update(body).digest("base64url")}`;
}
export function verifySlideLinkPreview(token: string, binding: Pick<SlideLinkPreviewClaims, "actorUserId" | "chapterId" | "permissionRevision">, secret?: string, now = Date.now()): SlideLinkPreviewClaims {
  const key = signingSecret(secret);
  const stale = () => new RoleSlideLinkError("Preview changed or expired. Refresh the review and try again.", 409);
  try {
    const [body, signature, extra] = token.split(".");
    if (!body || !signature || extra || !/^[A-Za-z0-9_-]+$/.test(signature)) throw stale();
    const supplied = Buffer.from(signature, "base64url"); const expected = createHmac("sha256", key).update(body).digest();
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) throw stale();
    const claims = claimsSchema.parse(JSON.parse(Buffer.from(body, "base64url").toString("utf8")));
    if (claims.actorUserId !== binding.actorUserId || claims.chapterId !== binding.chapterId || claims.permissionRevision !== binding.permissionRevision || claims.expiresAt <= now) throw stale();
    return claims;
  } catch { throw stale(); }
}
