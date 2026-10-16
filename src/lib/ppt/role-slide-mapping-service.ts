import { Prisma, type PrismaClient, type RoleSlideLinkBatch, type RoleSlideMapping } from "@prisma/client";
import { randomUUID, createHash } from "node:crypto";
import { z } from "zod";
import { prisma } from "../prisma";
import type { ChapterActionActor } from "../authorization/chapter-action";
import { lockLiveAssignmentAuthority } from "../roles/live-assignment-authority";
import { bulkApplyRequestSchema, slideLinkPreviewRequestSchema, type ApplyRoleSlideLinksInput, type PreviewRoleSlideLinksInput, type MappingOperation } from "./role-slide-link-contract";
import { suggestRoleSlideLinks, type SuggestedRoleLinks, type SuggestionRole } from "./role-slide-link-suggestions";
import { getActiveRoleDefaults, getRoleDefaultVersion } from "../roles/role-default-versions";
import { SLIDE_SPEC_MAP } from "../ppt-slides";
import { isCompatibleDesignationTemplate } from "./designation-template-registry";
import { RoleSlideLinkError, operationsHash, previewIdentity, signSlideLinkPreview, verifySlideLinkPreview, type SlideLinkPreviewClaims } from "./role-slide-link-preview";
export type RoleSlideLinkPreview = { roles: SuggestedRoleLinks[]; previewToken: string | null; expiresAt: number; beforeAfter: { roleId: string; before: unknown[]; after: unknown[] }[] };
export type RoleSlideLinkResult = { receiptId: string; operation: "APPLY" | "UNDO"; roleCount: number; mappingCount: number; undone: boolean };
type Tx = Prisma.TransactionClient;
type LockedRole = Prisma.RoleDefinitionGetPayload<{ include: { slideMappings: true } }>;
const bad = (message: string, status = 409, details?: unknown) => new RoleSlideLinkError(message, status, details);
function assertActor(chapterId: string, actor: ChapterActionActor) {
  if (actor.chapterId !== chapterId || !(actor.capabilities.includes("assignments.manage") || actor.capabilities.includes("roles.manage")) || !actor.capabilities.includes("ppt.edit")) throw bad("Forbidden", 403);
}
function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input); if (!parsed.success) throw bad("Invalid role slide-link request", 400, parsed.error.issues); return parsed.data;
}
function roleOf(role: LockedRole): SuggestionRole {
  return { id: role.id, name: role.name, slug: role.slug, displayMode: role.displayMode, defaultTemplateSlug: role.defaultTemplateSlug, isActive: role.isActive, mappingRevision: role.mappingRevision, updatedAt: role.updatedAt.toISOString(),
    mappings: role.slideMappings.map((row) => ({ slideId: row.slideId, templateKey: row.templateKey, displayOrder: row.displayOrder, displayMode: row.displayMode })) };
}
function requireOwnedMappingRows(chapterId: string, roles: LockedRole[]) {
  if (roles.some((role) => role.slideMappings.some((row) => row.chapterId !== chapterId || row.roleDefinitionId !== role.id))) throw bad("Role mappings require an ownership integrity review.", 503);
}
export async function previewRoleSlideLinks(chapterId: string, actor: ChapterActionActor, input: PreviewRoleSlideLinksInput, db: PrismaClient = prisma, now = Date.now()): Promise<RoleSlideLinkPreview> {
  assertActor(chapterId, actor); const parsed = parse(slideLinkPreviewRequestSchema, input);
  return db.$transaction(async (tx) => {
    const chapter = await tx.chapter.findUnique({ where: { id: chapterId }, select: { roleDefaultVersionId: true } }); if (!chapter) throw bad("Chapter not found", 404);
    const roles = await tx.roleDefinition.findMany({ where: { chapterId, isActive: true, ...(parsed.roleIds ? { id: { in: parsed.roleIds } } : {}) }, include: { slideMappings: { orderBy: { displayOrder: "asc" } } }, orderBy: [{ displayOrder: "asc" }, { id: "asc" }] });
    requireOwnedMappingRows(chapterId, roles);
    if (parsed.roleIds && roles.length !== parsed.roleIds.length) throw bad("Role not found", 404);
    if (roles.length > 100) throw bad("Select at most 100 roles explicitly. No roles were truncated.", 400);
    const [slides, ownership, consumed, active] = await Promise.all([
      tx.slideDefinition.findMany({ where: { chapterId }, select: { slideKey: true, label: true, slideType: true, isArchived: true, copyOfSlideId: true } }),
      tx.roleSlideMapping.findMany({ where: { chapterId }, select: { slideId: true, roleDefinitionId: true, roleDefinition: { select: { name: true } } } }),
      chapter.roleDefaultVersionId ? getRoleDefaultVersion(chapter.roleDefaultVersionId, tx) : null, getActiveRoleDefaults(tx),
    ]);
    const copyKeys = new Set(slides.filter(slide => slide.copyOfSlideId).map(slide => slide.slideKey));
    const suggestions = suggestRoleSlideLinks({ roles: roles.map(roleOf), slides: slides.filter(slide => !slide.copyOfSlideId).map((slide) => ({ slideId: slide.slideKey, name: slide.label, type: slide.slideType, archived: slide.isArchived })), owners: ownership.map((row) => ({ slideId: row.slideId, roleId: row.roleDefinitionId, roleName: row.roleDefinition.name })), consumed, active })
      .map(entry => ({ ...entry, candidates: entry.candidates.filter(candidate => !copyKeys.has(candidate.slideId)) }));
    const operations = parsed.draftOperations ?? [];
    if (operations.some((entry) => !roles.some((role) => role.id === entry.roleId))) throw bad("Role not found", 404);
    if (operations.length) await validateOperations(tx, chapterId, roles, operations);
    const activeFallbackVersionId = suggestions.some((entry) => entry.candidates.some((row) => row.source === "active-default")) ? active?.versionId ?? null : null;
    const claims: SlideLinkPreviewClaims = { actorUserId: actor.userId, chapterId, permissionRevision: actor.permissionRevision,
      consumedVersionId: chapter.roleDefaultVersionId, activeFallbackVersionId, roles: roles.map((role) => ({ roleId: role.id, mappingRevision: role.mappingRevision, updatedAt: role.updatedAt.toISOString() })),
      operationHash: operationsHash(operations, parsed.confirmedRoleIds ?? []), expiresAt: now + 30 * 60_000 };
    return { roles: suggestions, previewToken: roles.length ? signSlideLinkPreview(claims) : null, expiresAt: claims.expiresAt,
      beforeAfter: operations.map((entry) => ({ roleId: entry.roleId, before: roles.find((role) => role.id === entry.roleId)!.slideMappings.map((row) => ({ slideId: row.slideId, templateKey: row.templateKey, displayOrder: row.displayOrder, displayMode: row.displayMode })), after: entry.mappings })) };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 20_000 });
}
async function serializable<T>(db: PrismaClient, operation: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await db.$transaction(operation, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20_000 }); }
    catch (error) {
      const retryable = error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2034" || (error.code === "P2010" && ["40001", "40P01"].includes(String(error.meta?.code))));
      if (!retryable) throw error; if (attempt === 2) throw bad("Concurrent role edit. Refresh and retry.");
    }
  }
  throw bad("Concurrent role edit. Refresh and retry.");
}
export async function lockOwnedRoles(tx: Tx, chapterId: string, roleIds: string[]): Promise<LockedRole[]> {
  const ids = [...new Set(roleIds)].sort(); if (!ids.length) return [];
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "RoleDefinition" WHERE "chapterId" = ${chapterId} AND "id" IN (${Prisma.join(ids)}) ORDER BY "id" FOR UPDATE`);
  const roles = await tx.roleDefinition.findMany({ where: { chapterId, id: { in: ids } }, include: { slideMappings: true }, orderBy: { id: "asc" } });
  if (roles.length !== ids.length) throw bad("Role not found", 404); requireOwnedMappingRows(chapterId, roles); return roles;
}
export async function validateOperations(tx: Tx, chapterId: string, roles: LockedRole[], operations: MappingOperation[]) {
  const keys = operations.flatMap((entry) => entry.mappings.map((row) => row.slideId));
  const [slides, ownership] = await Promise.all([
    tx.slideDefinition.findMany({ where: { chapterId, slideKey: { in: keys } }, select: { slideKey: true, slideType: true, isArchived: true, copyOfSlideId: true } }),
    tx.roleSlideMapping.findMany({ where: { chapterId, slideId: { in: keys } }, select: { slideId: true, roleDefinitionId: true, roleDefinition: { select: { name: true } } } }),
  ]);
  for (const operation of operations) {
    const role = roles.find((entry) => entry.id === operation.roleId); if (!role) throw bad("Role not found", 404);
    if (!role.isActive || role.mappingRevision !== operation.expectedMappingRevision) throw bad("Role changed since review. Refresh and retry.");
    if (operation.mode === "add-if-unmapped" && role.slideMappings.length) throw bad("Role already has mappings. Explicit replacement review is required.");
    for (const row of operation.mappings) {
      const slide = slides.find((entry) => entry.slideKey === row.slideId); const type = slide?.slideType ?? SLIDE_SPEC_MAP.get(row.slideId)?.type;
      if (slide?.copyOfSlideId) throw bad('This slide follows its original and cannot be linked separately.', 409, { code: 'COPY_CANNOT_BE_MAPPED', slideId: row.slideId });
      if (!type) throw bad("Slide not found", 404);
      if (slide?.isArchived || !isCompatibleDesignationTemplate(row.templateKey, type, row.displayMode, row.slideId)) throw bad("Choose a supported template for an active designation slide.", 400, { slideId: row.slideId });
      const owner = ownership.find((entry) => entry.slideId === row.slideId && entry.roleDefinitionId !== role.id);
      if (owner) throw bad(`Slide is already linked to ${owner.roleDefinition.name}.`, 409, { slideId: row.slideId, ownerRoleId: owner.roleDefinitionId, ownerName: owner.roleDefinition.name });
    }
  }
}
const mappingSnapshot = (rows: RoleSlideMapping[]) => rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() }));
const revisionSnapshot = (roles: LockedRole[]) => roles.map((role) => ({ roleId: role.id, mappingRevision: role.mappingRevision, updatedAt: role.updatedAt.toISOString() }));
function receiptResult(row: RoleSlideLinkBatch, actor: ChapterActionActor, hash: string): RoleSlideLinkResult {
  if (row.actorUserId !== actor.userId) throw bad("Receipt not found", 404);
  if (row.canonicalRequestHash !== hash) throw bad("This request key was already used for a different review.");
  const result = row.result as unknown as RoleSlideLinkResult;
  return { ...result, undone: row.operation === "UNDO" || row.undoneAt !== null };
}
const receiptWhere = (chapterId: string, operation: "APPLY" | "UNDO", idempotencyKey: string) => ({ chapterId_operation_idempotencyKey: { chapterId, operation, idempotencyKey } });
async function collisionOrThrow(db: PrismaClient, chapterId: string, operation: "APPLY" | "UNDO", key: string, actor: ChapterActionActor, hash: string, error: unknown): Promise<RoleSlideLinkResult> {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    const receipt = await db.roleSlideLinkBatch.findUnique({ where: receiptWhere(chapterId, operation, key) }); if (receipt) return receiptResult(receipt, actor, hash);
    throw bad("Slide ownership changed. Refresh the review and retry.");
  }
  throw error;
}
export async function applyRoleSlideLinks(chapterId: string, actor: ChapterActionActor, input: ApplyRoleSlideLinksInput, db: PrismaClient = prisma, now = Date.now()): Promise<RoleSlideLinkResult> {
  assertActor(chapterId, actor); const parsed = parse(bulkApplyRequestSchema, input);
  const identity = previewIdentity(parsed.previewToken); const hash = createHash("sha256").update(`${identity}:${operationsHash(parsed.operations, parsed.confirmedRoleIds)}`).digest("hex");
  const accepted = await db.roleSlideLinkBatch.findUnique({ where: receiptWhere(chapterId, "APPLY", parsed.idempotencyKey) });
  if (accepted) return receiptResult(accepted, actor, hash);
  const claims = verifySlideLinkPreview(parsed.previewToken, { actorUserId: actor.userId, chapterId, permissionRevision: actor.permissionRevision }, undefined, now);
  if (claims.operationHash !== operationsHash(parsed.operations, parsed.confirmedRoleIds)) throw bad("Reviewed mappings changed. Refresh the review.");
  try {
    return await serializable(db, async (tx) => {
      await lockLiveAssignmentAuthority(tx, chapterId, actor.userId);
      const roles = await lockOwnedRoles(tx, chapterId, parsed.operations.map((entry) => entry.roleId));
      const replay = await tx.roleSlideLinkBatch.findUnique({ where: receiptWhere(chapterId, "APPLY", parsed.idempotencyKey) }); if (replay) return receiptResult(replay, actor, hash);
      for (const role of roles) {
        const bound = claims.roles.find((entry) => entry.roleId === role.id);
        if (!bound || bound.mappingRevision !== role.mappingRevision || bound.updatedAt !== role.updatedAt.toISOString() || !role.isActive) throw bad("Role changed since review. Refresh and retry.");
      }
      const chapter = await tx.chapter.findUnique({ where: { id: chapterId }, select: { roleDefaultVersionId: true } });
      if (chapter?.roleDefaultVersionId !== claims.consumedVersionId) throw bad("Chapter default provenance changed. Refresh the review.");
      if (claims.activeFallbackVersionId) {
        const settings = await tx.platformSettings.findUnique({ where: { id: "singleton" }, select: { activeRoleDefaultVersionId: true } });
        if (settings?.activeRoleDefaultVersionId !== claims.activeFallbackVersionId) throw bad("Default suggestions changed. Refresh the review.");
      }
      await validateOperations(tx, chapterId, roles, parsed.operations);
      const beforeMappings = mappingSnapshot(roles.flatMap((role) => role.slideMappings)); const beforeRevisions = revisionSnapshot(roles);
      await replaceValidatedMappings(tx, chapterId, actor.userId, parsed.operations);
      const afterRoles = await tx.roleDefinition.findMany({ where: { chapterId, id: { in: roles.map((role) => role.id) } }, include: { slideMappings: true }, orderBy: { id: "asc" } });
      const result: RoleSlideLinkResult = { receiptId: randomUUID(), operation: "APPLY", roleCount: roles.length, mappingCount: parsed.operations.reduce((count, entry) => count + entry.mappings.length, 0), undone: false };
      await tx.roleSlideLinkBatch.create({ data: { id: result.receiptId, chapterId, actorUserId: actor.userId, operation: "APPLY", idempotencyKey: parsed.idempotencyKey, canonicalRequestHash: hash, previewIdentity: identity,
        pinnedDefaultVersionId: claims.activeFallbackVersionId ?? claims.consumedVersionId, beforeMappings, afterMappings: mappingSnapshot(afterRoles.flatMap((role) => role.slideMappings)), beforeRevisions, afterRevisions: revisionSnapshot(afterRoles), result, createdAt: new Date(now) } });
      return result;
    });
  } catch (error) { return collisionOrThrow(db, chapterId, "APPLY", parsed.idempotencyKey, actor, hash, error); }
}
/** Called only after the complete operation is validated under deterministic role locks. */
export async function replaceValidatedMappings(tx: Tx, chapterId: string, actorUserId: string, operations: MappingOperation[], options?: { nullableTemplates?: ReadonlySet<string>; preserveUnchanged?: boolean }) {
  for (const operation of operations) {
    const data = operation.mappings.map((row) => ({ ...row, templateKey: options?.nullableTemplates?.has(row.slideId) ? null : row.templateKey, chapterId, roleDefinitionId: operation.roleId, updatedBy: actorUserId }));
    const current = options?.preserveUnchanged ? await tx.roleSlideMapping.findMany({ where: { chapterId, roleDefinitionId: operation.roleId } }) : [];
    const unchanged = current.filter((row) => data.some((next) => next.slideId === row.slideId && next.templateKey === row.templateKey && next.displayMode === row.displayMode && next.displayOrder === row.displayOrder));
    await tx.roleSlideMapping.deleteMany({ where: { chapterId, roleDefinitionId: operation.roleId, ...(unchanged.length ? { id: { notIn: unchanged.map((row) => row.id) } } : {}) } });
    const creates = data.filter((row) => !unchanged.some((existing) => existing.slideId === row.slideId));
    if (creates.length) await tx.roleSlideMapping.createMany({ data: creates });
    await tx.roleDefinition.update({ where: { id: operation.roleId }, data: { mappingRevision: { increment: 1 }, updatedBy: actorUserId } });
  }
}
const retainedMappingsSchema = z.array(z.object({ id: z.string(), roleDefinitionId: z.string(), chapterId: z.string(), slideId: z.string(), displayOrder: z.number().int(), displayMode: z.enum(["ROLE_TITLE", "COMPANY_INFO", "MEMBER_NAME", "COMPANY_ONLY", "BLANK"]), templateKey: z.string().nullable(), createdAt: z.string(), updatedAt: z.string(), updatedBy: z.string().nullable() }).strict());
const retainedRevisionsSchema = z.array(z.object({ roleId: z.string(), mappingRevision: z.number().int(), updatedAt: z.string() }).strict());
const mappingState = (rows: z.infer<typeof retainedMappingsSchema>) => JSON.stringify(rows.map((row) => ({ id: row.id, chapterId: row.chapterId, roleDefinitionId: row.roleDefinitionId, slideId: row.slideId,
  templateKey: row.templateKey, displayOrder: row.displayOrder, displayMode: row.displayMode, createdAt: row.createdAt, updatedAt: row.updatedAt, updatedBy: row.updatedBy })).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
export async function undoRoleSlideLinks(chapterId: string, actor: ChapterActionActor, receiptId: string, key: string, db: PrismaClient = prisma, now = Date.now()): Promise<RoleSlideLinkResult> {
  assertActor(chapterId, actor); if (!z.string().uuid().safeParse(receiptId).success || !z.string().uuid().safeParse(key).success) throw bad("Invalid receipt or request key", 400);
  const hash = createHash("sha256").update(JSON.stringify({ receiptId })).digest("hex");
  const accepted = await db.roleSlideLinkBatch.findUnique({ where: receiptWhere(chapterId, "UNDO", key) }); if (accepted) return receiptResult(accepted, actor, hash);
  const parent = await db.roleSlideLinkBatch.findFirst({ where: { id: receiptId, chapterId, operation: "APPLY", actorUserId: actor.userId } }); if (!parent) throw bad("Receipt not found", 404);
  if (parent.undoneAt) {
    const previousUndo = await db.roleSlideLinkBatch.findFirst({ where: { chapterId, operation: "UNDO", parentApplyReceiptId: receiptId, actorUserId: actor.userId } });
    if (!previousUndo) throw bad("Undo receipt is unavailable.", 503); return { ...(previousUndo.result as unknown as RoleSlideLinkResult), undone: true };
  }
  const revisions = retainedRevisionsSchema.parse(parent.afterRevisions); const beforeMappings = retainedMappingsSchema.parse(parent.beforeMappings);
  try {
    return await serializable(db, async (tx) => {
      await lockLiveAssignmentAuthority(tx, chapterId, actor.userId);
      let roles: LockedRole[];
      try { roles = await lockOwnedRoles(tx, chapterId, revisions.map((role) => role.roleId)); } catch (error) { if (error instanceof RoleSlideLinkError && error.status === 404) throw bad("Role was deleted after Apply. Undo is unavailable."); throw error; }
      const replay = await tx.roleSlideLinkBatch.findUnique({ where: receiptWhere(chapterId, "UNDO", key) }); if (replay) return receiptResult(replay, actor, hash);
      const currentParent = await tx.roleSlideLinkBatch.findFirst({ where: { id: receiptId, chapterId, operation: "APPLY", actorUserId: actor.userId } }); if (!currentParent) throw bad("Receipt not found", 404);
      if (currentParent.undoneAt) {
        const previousUndo = await tx.roleSlideLinkBatch.findFirst({ where: { chapterId, operation: "UNDO", parentApplyReceiptId: receiptId, actorUserId: actor.userId } });
        if (!previousUndo) throw bad("Undo receipt is unavailable.", 503); return { ...(previousUndo.result as unknown as RoleSlideLinkResult), undone: true };
      }
      if (now - currentParent.createdAt.getTime() >= 24 * 3_600_000) throw bad("The 24-hour Undo window has expired.");
      for (const role of roles) {
        const previous = revisions.find((entry) => entry.roleId === role.id)!;
        if (!role.isActive || role.mappingRevision !== previous.mappingRevision || role.updatedAt.toISOString() !== previous.updatedAt) throw bad("Role changed after Apply. Undo would overwrite a later edit.");
      }
      if (mappingState(mappingSnapshot(roles.flatMap((role) => role.slideMappings))) !== mappingState(retainedMappingsSchema.parse(currentParent.afterMappings))) throw bad("Mappings changed after Apply. Undo would overwrite a later edit.");
      const linkedCopy = await tx.slideDefinition.findFirst({ where: { chapterId, slideKey: { in: beforeMappings.map(row => row.slideId) }, copyOfSlideId: { not: null } }, select: { slideKey: true } });
      if (linkedCopy) throw bad('This slide follows its original and cannot be linked separately.', 409, { code: 'COPY_CANNOT_BE_MAPPED', slideId: linkedCopy.slideKey });
      const owners = await tx.roleSlideMapping.findMany({ where: { chapterId, slideId: { in: beforeMappings.map((row) => row.slideId) } }, include: { roleDefinition: { select: { name: true } } } });
      for (const row of beforeMappings) {
        if (row.chapterId !== chapterId || !roles.some((role) => role.id === row.roleDefinitionId)) throw bad("Undo snapshot is invalid.", 503);
        const owner = owners.find((entry) => entry.slideId === row.slideId && entry.roleDefinitionId !== row.roleDefinitionId);
        if (owner) throw bad(`Slide is now linked to ${owner.roleDefinition.name}.`, 409, { ownerName: owner.roleDefinition.name, ownerRoleId: owner.roleDefinitionId, slideId: row.slideId });
      }
      const undoBefore = mappingSnapshot(roles.flatMap((role) => role.slideMappings)); const undoRevisions = revisionSnapshot(roles);
      await tx.roleSlideMapping.deleteMany({ where: { chapterId, roleDefinitionId: { in: roles.map((role) => role.id) } } });
      if (beforeMappings.length) await tx.roleSlideMapping.createMany({ data: beforeMappings.map((row) => ({ ...row, createdAt: new Date(row.createdAt), updatedAt: new Date(row.updatedAt) })) });
      for (const role of roles) await tx.roleDefinition.update({ where: { id: role.id }, data: { mappingRevision: { increment: 1 }, updatedBy: actor.userId } });
      const afterRoles = await tx.roleDefinition.findMany({ where: { chapterId, id: { in: roles.map((role) => role.id) } }, include: { slideMappings: true }, orderBy: { id: "asc" } });
      const result: RoleSlideLinkResult = { receiptId: randomUUID(), operation: "UNDO", roleCount: roles.length, mappingCount: beforeMappings.length, undone: true };
      await tx.roleSlideLinkBatch.update({ where: { id: receiptId }, data: { undoneAt: new Date(now) } });
      await tx.roleSlideLinkBatch.create({ data: { id: result.receiptId, chapterId, actorUserId: actor.userId, operation: "UNDO", idempotencyKey: key, canonicalRequestHash: hash, parentApplyReceiptId: receiptId,
        pinnedDefaultVersionId: parent.pinnedDefaultVersionId, beforeMappings: undoBefore, afterMappings: beforeMappings, beforeRevisions: undoRevisions, afterRevisions: revisionSnapshot(afterRoles), result, createdAt: new Date(now) } });
      return result;
    });
  } catch (error) { return collisionOrThrow(db, chapterId, "UNDO", key, actor, hash, error); }
}
