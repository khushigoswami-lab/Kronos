import { z } from "zod";
import { Prisma, type PrismaClient, type RoleDefinition } from "@prisma/client";
import { randomUUID } from "node:crypto";
import type { ChapterActionActor } from "../authorization/chapter-action";
import { prisma } from "../prisma";
import { SLIDE_SPEC_MAP, CANONICAL_DESIGNATION_TEMPLATES } from "../ppt-slides";
import { DESIGNATION_DISPLAY_MODES, DESIGNATION_TEMPLATE_KEYS, LEGACY_TITLE_ONLY_SLIDE_KEY } from "../ppt/designation-template-registry";
import { lockOwnedRoles, validateOperations, replaceValidatedMappings } from "../ppt/role-slide-mapping-service";
import { RoleSlideLinkError } from "../ppt/role-slide-link-preview";
import type { MappingOperation } from "../ppt/role-slide-link-contract";
import { isMemberFields } from "../ppt/member-fields.mjs";
import { isProtectedAssignmentRole } from "./protected-assignment-roles";
import { lockLiveAssignmentAuthority } from "./live-assignment-authority";
const fieldsUnderPhoto = z.object({ role: z.boolean().optional(), category: z.boolean().optional(), company: z.boolean().optional() }).strict().refine(isMemberFields, "Choose Name only, Role, Category, Company, or Category and Company.").nullable();
export const updateRoleFieldsUnderPhotoSchema = z.object({ fieldsUnderPhoto }).strict();
const mode = z.enum(DESIGNATION_DISPLAY_MODES);
const mapping = z.object({ slideId: z.string().min(1).max(200), displayOrder: z.number().int().min(0).default(0), displayMode: mode.optional(), templateKey: z.string().min(1).nullable().optional() }).strict().superRefine((row, ctx) => {
  if (row.templateKey && !DESIGNATION_TEMPLATE_KEYS.includes(row.templateKey as typeof DESIGNATION_TEMPLATE_KEYS[number]) && !(row.templateKey === "title_only" && row.slideId === LEGACY_TITLE_ONLY_SLIDE_KEY)) ctx.addIssue({ code: "custom", path: ["templateKey"], message: "Choose a supported designation template." });
});
const mappings = z.array(mapping).max(500).superRefine((rows, ctx) => { if (new Set(rows.map((row) => row.slideId)).size !== rows.length) ctx.addIssue({ code: "custom", message: "A slide may appear only once." }); });
const metadata = z.object({ name: z.string().trim().min(1).max(100), allowMultiple: z.boolean(), frequency: z.enum(["WEEKLY", "MONTHLY", "TENURE"]), maxPerSlide: z.number().int().min(1).max(50).optional(), maxSlidePages: z.number().int().min(1).max(20).nullable().optional(), displayMode: mode.optional() });
export const createRoleDefinitionSchema = metadata.extend({ mappings: mappings.optional() }).strict();
export const updateRoleDefinitionSchema = metadata.partial().extend({ fieldsUnderPhoto: fieldsUnderPhoto.optional(), isActive: z.boolean().optional(), mappings: mappings.optional(), expectedMappingRevision: z.number().int().min(0).optional() }).strict();
export const replaceRoleMappingsSchema = z.object({ mappings, expectedMappingRevision: z.number().int().min(0).optional() }).strict();
export const reorderRoleDefinitionsSchema = z.object({ orderedIds: z.array(z.string().uuid()).min(1) }).strict().superRefine((input, ctx) => {
  if (new Set(input.orderedIds).size !== input.orderedIds.length) ctx.addIssue({ code: "custom", message: "A role may appear only once." });
});
type Tx = Prisma.TransactionClient;
type OwnedRole = Awaited<ReturnType<typeof lockOwnedRoles>>[number];
const bad = (message: string, status = 409, details?: unknown) => new RoleSlideLinkError(message, status, details);
const roleNameSlug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
function parse<T>(schema: z.ZodType<T>, input: unknown): T { const result = schema.safeParse(input); if (!result.success) throw bad("Invalid role request", 400, result.error.issues); return result.data; }
function actorScope(chapterId: string, actor: ChapterActionActor, maps = false) {
  if (!chapterId) throw bad("Select a chapter", 400);
  if (actor.chapterId !== chapterId || !(actor.capabilities.includes("assignments.manage") || actor.capabilities.includes("roles.manage")) || (maps && !actor.capabilities.includes("ppt.edit"))) throw bad("Forbidden", 403);
}
async function transaction<T>(db: PrismaClient, chapterId: string, actor: ChapterActionActor, action: (tx: Tx, canManageProtectedRoles: boolean) => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await db.$transaction(async (tx) => {
      const canManageProtectedRoles = await lockLiveAssignmentAuthority(tx, chapterId, actor.userId);
      return action(tx, canManageProtectedRoles);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20_000 }); }
    catch (error) {
      const retry = error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2034" || (error.code === "P2010" && ["40001", "40P01"].includes(String(error.meta?.code))));
      if (retry && attempt < 2) continue;
      if (retry) throw bad("Concurrent role edit. Refresh and retry.");
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw bad("A role name or slide ownership changed. Refresh and retry.");
      throw error;
    }
  }
  throw bad("Concurrent role edit. Refresh and retry.");
}
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
async function history(tx: Tx, chapterId: string, actor: ChapterActionActor, type: "ADD" | "UPDATE" | "ACTIVATE" | "DEACTIVATE" | "DELETE_ROLE", role: RoleDefinition, before: unknown, after: unknown) {
  await tx.roleAssignmentEvent.create({ data: { chapterId, roleId: role.id, roleName: role.name, roleSlug: role.slug, eventType: type, beforeJson: before === null ? Prisma.DbNull : json(before), afterJson: after === null ? Prisma.DbNull : json(after), actorUserId: actor.userId, requestId: randomUUID() } });
}
async function seatingReferences(tx: Tx, chapterId: string, roleId: string) {
  const refs = await tx.seatingAssignment.findMany({ where: { roleDefinitionId: roleId }, select: { id: true, seatNumber: true, orderId: true, order: { select: { chapterId: true } } } });
  if (refs.some((ref) => ref.order.chapterId !== chapterId)) throw bad("Role seating references require an ownership integrity review.", 503);
  if (refs.length) throw bad("Remove or replace the explicit seating role reference before changing this role.", 409, { seatingReferences: refs });
}
const sameMaps = (role: OwnedRole, rows: (Omit<z.infer<typeof mappings>[number], "displayMode"> & { displayMode: z.infer<typeof mode> })[]) => rows.length === role.slideMappings.length && rows.every((row) => role.slideMappings.some((old) => old.slideId === row.slideId && old.templateKey === (row.templateKey ?? null) && old.displayMode === row.displayMode && old.displayOrder === row.displayOrder));
/** A link without its own subtitle mode follows the role's mode (the single subtitle setting). */
async function saveMaps(tx: Tx, chapterId: string, role: OwnedRole, actor: ChapterActionActor, input: z.infer<typeof mappings>, roleMode: z.infer<typeof mode> = role.displayMode): Promise<boolean> {
  const rows = input.map((row) => ({ ...row, displayMode: row.displayMode ?? roleMode }));
  if (sameMaps(role, rows)) return false;
  const operation: MappingOperation = { roleId: role.id, expectedMappingRevision: role.mappingRevision, mode: "replace-confirmed", mappings: rows.map((row) => {
    const effective = row.templateKey ?? SLIDE_SPEC_MAP.get(row.slideId)?.templateKey ?? CANONICAL_DESIGNATION_TEMPLATES[row.slideId];
    if (!effective) throw bad("Choose an explicit template for this custom designation slide.", 400, { slideId: row.slideId });
    return { ...row, templateKey: effective };
  }) };
  await validateOperations(tx, chapterId, [role], [operation]);
  await replaceValidatedMappings(tx, chapterId, actor.userId, [operation], { nullableTemplates: new Set(rows.filter((row) => row.templateKey == null).map((row) => row.slideId)), preserveUnchanged: true });
  return true;
}
function revision(role: OwnedRole, expected?: number) { if (expected !== undefined && expected !== role.mappingRevision) throw bad("Role changed since it was loaded. Refresh and retry."); }
export async function createRoleDefinition(chapterId: string, actor: ChapterActionActor, input: unknown, db: PrismaClient = prisma) {
  const parsed = parse(createRoleDefinitionSchema, input); actorScope(chapterId, actor, parsed.mappings !== undefined);
  const slug = roleNameSlug(parsed.name); if (!slug) throw bad("Role name must contain letters or numbers.", 400);
  return transaction(db, chapterId, actor, async (tx, canManageProtectedRoles) => {
    if (!canManageProtectedRoles && isProtectedAssignmentRole(slug)) throw bad("Only a Chapter Admin may create protected roles.", 403);
    const { mappings: rows, ...data } = parsed;
    const chapter = await tx.chapter.findUniqueOrThrow({ where: { id: chapterId }, select: { settings: true } }); const configured = (chapter.settings as Record<string, unknown> | null)?.maxPerSlide;
    const maxPerSlide = parsed.maxPerSlide ?? (typeof configured === "number" && Number.isInteger(configured) && configured >= 1 && configured <= 50 ? configured : undefined);
    const max = await tx.roleDefinition.aggregate({ where: { chapterId }, _max: { displayOrder: true } });
    const created = await tx.roleDefinition.create({ data: { ...data, chapterId, slug, maxPerSlide, displayOrder: (max._max.displayOrder ?? -1) + 1, updatedBy: actor.userId }, include: { slideMappings: true } });
    if (rows !== undefined) await saveMaps(tx, chapterId, created, actor, rows, created.displayMode);
    const result = await tx.roleDefinition.findUniqueOrThrow({ where: { id: created.id }, include: { slideMappings: true } }); await history(tx, chapterId, actor, "ADD", result, null, result); return result;
  });
}
export async function updateRoleDefinition(chapterId: string, roleId: string, actor: ChapterActionActor, input: unknown, db: PrismaClient = prisma) {
  const parsed = parse(updateRoleDefinitionSchema, input); actorScope(chapterId, actor, parsed.mappings !== undefined);
  return transaction(db, chapterId, actor, async (tx, canManageProtectedRoles) => {
    const role = (await lockOwnedRoles(tx, chapterId, [roleId]))[0]; revision(role, parsed.expectedMappingRevision);
    if (!canManageProtectedRoles) {
      const renaming = parsed.name !== undefined && parsed.name !== role.name;
      if ((isProtectedAssignmentRole(role.slug) && (renaming || (parsed.isActive !== undefined && parsed.isActive !== role.isActive)))
        || (renaming && isProtectedAssignmentRole(roleNameSlug(parsed.name!)))) {
        throw bad("Only a Chapter Admin may rename or deactivate protected roles.", 403);
      }
    }
    const { mappings: rows, fieldsUnderPhoto: fields, ...data } = parsed; delete data.expectedMappingRevision;
    const transition = parsed.isActive !== undefined && parsed.isActive !== role.isActive;
    if (transition && parsed.isActive === false) await seatingReferences(tx, chapterId, roleId);
    const mapsChanged = rows !== undefined && await saveMaps(tx, chapterId, role, actor, rows, parsed.displayMode ?? role.displayMode);
    const metadataChanged = Object.entries(data).some(([key, value]) => role[key as keyof RoleDefinition] !== value)
      || (fields !== undefined && JSON.stringify(role.fieldsUnderPhoto) !== JSON.stringify(fields));
    if (!mapsChanged && !metadataChanged) return role;
    const updated = await tx.roleDefinition.update({ where: { id: roleId }, data: { ...data, ...(fields !== undefined ? { fieldsUnderPhoto: fields === null ? Prisma.DbNull : fields } : {}), updatedBy: actor.userId, ...(!mapsChanged ? { mappingRevision: { increment: 1 } } : {}) }, include: { slideMappings: true } });
    await history(tx, chapterId, actor, transition ? parsed.isActive ? "ACTIVATE" : "DEACTIVATE" : "UPDATE", updated, role, updated); return updated;
  });
}
/** Narrow PPT caption writer: no names, mappings, activation or assignments. */
export async function updateRoleFieldsUnderPhoto(chapterId: string, roleId: string, actor: ChapterActionActor, input: unknown, db: PrismaClient = prisma) {
  if (!chapterId) throw bad("Select a chapter", 400);
  if (actor.chapterId !== chapterId || !actor.capabilities.includes("ppt.edit")) throw bad("Forbidden", 403);
  const parsed = parse(updateRoleFieldsUnderPhotoSchema, input);
  return transaction(db, chapterId, actor, async (tx) => {
    const role = (await lockOwnedRoles(tx, chapterId, [roleId]))[0];
    if (JSON.stringify(role.fieldsUnderPhoto) === JSON.stringify(parsed.fieldsUnderPhoto)) return role;
    const updated = await tx.roleDefinition.update({ where: { id: roleId }, data: {
      fieldsUnderPhoto: parsed.fieldsUnderPhoto === null ? Prisma.DbNull : parsed.fieldsUnderPhoto,
      updatedBy: actor.userId, mappingRevision: { increment: 1 },
    }, include: { slideMappings: true } });
    await history(tx, chapterId, actor, "UPDATE", updated, role, updated);
    return updated;
  });
}
export async function deleteRoleDefinition(chapterId: string, roleId: string, actor: ChapterActionActor, db: PrismaClient = prisma) {
  actorScope(chapterId, actor);
  if (!actor.capabilities.includes("roles.manage")) throw bad("Forbidden", 403);
  return transaction(db, chapterId, actor, async (tx, canManageProtectedRoles) => {
    if (!canManageProtectedRoles) throw bad("Forbidden", 403);
    const role = (await lockOwnedRoles(tx, chapterId, [roleId]))[0]; if (role.isActive) throw bad("Deactivate the role before deleting it.");
    const count = await tx.chapterDesignation.count({ where: { roleDefinitionId: roleId } }); if (count) throw bad("Remove the current assignments explicitly before deleting this role.", 409, { assigneeCount: count });
    await seatingReferences(tx, chapterId, roleId); await history(tx, chapterId, actor, "DELETE_ROLE", role, role, null);
    await tx.roleDefinition.delete({ where: { id: roleId } });
  });
}
export async function replaceRoleSlideMappings(chapterId: string, roleId: string, actor: ChapterActionActor, input: unknown, db: PrismaClient = prisma) {
  const parsed = parse(replaceRoleMappingsSchema, input); actorScope(chapterId, actor, true);
  return transaction(db, chapterId, actor, async (tx) => {
    const role = (await lockOwnedRoles(tx, chapterId, [roleId]))[0]; revision(role, parsed.expectedMappingRevision);
    if (await saveMaps(tx, chapterId, role, actor, parsed.mappings)) {
      const updated = await tx.roleDefinition.findUniqueOrThrow({ where: { id: roleId }, include: { slideMappings: true } }); await history(tx, chapterId, actor, "UPDATE", updated, role, updated);
    }
    return tx.roleSlideMapping.findMany({ where: { chapterId, roleDefinitionId: roleId }, orderBy: { displayOrder: "asc" } });
  });
}
export async function reorderRoleDefinitions(chapterId: string, actor: ChapterActionActor, input: unknown, db: PrismaClient = prisma) {
  const parsed = parse(reorderRoleDefinitionsSchema, input); actorScope(chapterId, actor);
  return transaction(db, chapterId, actor, async (tx) => {
    const locked = new Map((await lockOwnedRoles(tx, chapterId, parsed.orderedIds)).map((role) => [role.id, role]));
    for (const [displayOrder, id] of parsed.orderedIds.entries()) {
      const role = locked.get(id)!; if (role.displayOrder === displayOrder) continue;
      const updated = await tx.roleDefinition.update({ where: { id }, data: { displayOrder, updatedBy: actor.userId, mappingRevision: { increment: 1 } }, include: { slideMappings: true } });
      await history(tx, chapterId, actor, "UPDATE", updated, role, updated);
    }
  });
}
