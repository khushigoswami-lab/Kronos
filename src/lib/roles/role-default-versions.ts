import { Prisma, type PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { prisma } from "../prisma";
import { roleDefaultDraftSchema, roleDefaultPublishSchema, type RoleDefaultDraft } from "./role-default-validation";
import type { PublishRoleDefaultsInput, RoleDefaultSnapshot } from "./default-version-contract";
import { prepareCanonicalRoleDefaultDraft } from "./canonical-default-source";
import { createRoleDefaultManifestHash } from "./role-default-manifest";
import { buildCatalogRoleDefaultDraft, CATALOG_ROLE_DEFAULT_SOURCE_KIND, CATALOG_ROLE_DEFAULT_SOURCE_REFERENCE } from "./catalog-default-source";
import { DEFAULT_STARTER_SLIDE_KEYS, SLIDE_CATALOG } from "../ppt-slides";

export class RoleDefaultError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
const includeSnapshot = { templates: { include: { mappings: true } }, blueprints: true } as const;
type StoredVersion = Prisma.RoleDefaultVersionGetPayload<{ include: typeof includeSnapshot }>;

function snapshotOf(version: StoredVersion): RoleDefaultSnapshot {
  const draft = roleDefaultDraftSchema.parse({
    sourceManifestHash: version.sourceManifestHash,
    templates: version.templates.sort((a, b) => a.displayOrder - b.displayOrder || a.slug.localeCompare(b.slug)).map((role) => ({
      slug: role.slug, name: role.name, displayOrder: role.displayOrder, isEnabled: role.isEnabled,
      allowMultiple: role.allowMultiple, frequency: role.frequency, displayMode: role.displayMode,
      maxPerSlide: role.maxPerSlide, maxSlidePages: role.maxSlidePages,
      mappings: role.mappings.sort((a, b) => a.displayOrder - b.displayOrder || a.slideKey.localeCompare(b.slideKey)).map((mapping) => ({
        slideKey: mapping.slideKey, displayOrder: mapping.displayOrder, displayMode: mapping.displayMode, templateKey: mapping.templateKey,
      })),
    })),
    blueprints: version.blueprints.sort((a, b) => a.displayOrder - b.displayOrder || a.slideKey.localeCompare(b.slideKey)).map((entry) => ({
      slideKey: entry.slideKey, name: entry.name, type: entry.type, displayOrder: entry.displayOrder, config: entry.config,
    })),
  });
  if (createRoleDefaultManifestHash(draft) !== version.manifestHash) throw new RoleDefaultError("Role-default snapshot integrity check failed. Contact the platform administrator.", 503);
  return { ...draft, versionId: version.id, versionNumber: version.versionNumber, createdAt: version.createdAt.toISOString(),
    sourceKind: version.sourceKind, sourceReference: version.sourceReference, manifestHash: version.manifestHash };
}

export async function getRoleDefaultVersion(versionId: string, db: PrismaClient | Prisma.TransactionClient = prisma): Promise<RoleDefaultSnapshot | null> {
  const version = await db.roleDefaultVersion.findUnique({ where: { id: versionId }, include: includeSnapshot });
  return version ? snapshotOf(version) : null;
}

export async function getActiveRoleDefaults(db: PrismaClient | Prisma.TransactionClient = prisma): Promise<RoleDefaultSnapshot | null> {
  const settings = await db.platformSettings.findUnique({ where: { id: "singleton" }, select: { activeRoleDefaultVersionId: true } });
  if (!settings?.activeRoleDefaultVersionId) return null;
  const snapshot = await getRoleDefaultVersion(settings.activeRoleDefaultVersionId, db);
  if (!snapshot) throw new RoleDefaultError("Active role defaults could not be loaded. Contact the platform administrator.", 503);
  return snapshot;
}

async function requireActiveSuperAdmin(tx: Prisma.TransactionClient, actorUserId: string) {
  const actor = await tx.user.findUnique({ where: { id: actorUserId }, select: { role: true, status: true } });
  if (actor?.role !== "SUPER_ADMIN" || actor.status !== "ACTIVE") throw new RoleDefaultError("Forbidden", 403);
}

async function serializable<T>(db: PrismaClient, operation: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await db.$transaction(operation, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20_000 }); }
    catch (error) {
      const retryable = error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === "P2034" || (error.code === "P2010" && ["40001", "40P01"].includes(String(error.meta?.code))));
      if (!retryable) throw error;
      if (attempt === 2) throw new RoleDefaultError("Concurrent role-default publication. Refresh and try again.", 409);
    }
  }
  throw new RoleDefaultError("Concurrent role-default publication. Refresh and try again.", 409);
}

async function lockSettings(tx: Prisma.TransactionClient) {
  await tx.platformSettings.upsert({ where: { id: "singleton" }, create: { id: "singleton" }, update: {} });
  await tx.$queryRaw`SELECT "id" FROM "PlatformSettings" WHERE "id" = 'singleton' FOR UPDATE`;
}

async function insertSnapshot(tx: Prisma.TransactionClient, draft: RoleDefaultDraft, metadata: {
  versionNumber: number; actorUserId: string; sourceKind: string; sourceReference: string;
}): Promise<RoleDefaultSnapshot> {
  const versionId = randomUUID();
  await tx.roleDefaultVersion.create({ data: { id: versionId, versionNumber: metadata.versionNumber, createdBy: metadata.actorUserId,
    sourceKind: metadata.sourceKind, sourceReference: metadata.sourceReference, sourceManifestHash: draft.sourceManifestHash,
    manifestHash: createRoleDefaultManifestHash(draft) } });
  for (const { mappings, ...role } of draft.templates) {
    const template = await tx.roleDefaultTemplate.create({ data: { versionId, ...role } });
    if (mappings.length) await tx.roleDefaultTemplateSlideMapping.createMany({ data: mappings.map((mapping) => ({ versionId, templateId: template.id, ...mapping })) });
  }
  if (draft.blueprints.length) await tx.roleDefaultSlideBlueprint.createMany({ data: draft.blueprints.map((blueprint) => ({ ...blueprint, versionId, config: blueprint.config as Prisma.InputJsonValue })) });
  const accepted = await getRoleDefaultVersion(versionId, tx);
  if (!accepted) throw new RoleDefaultError("Role-default publication could not be verified.", 503);
  return accepted;
}

export async function bootstrapCanonicalRoleDefaults(source: { roleJson: string; mappingJson: string }, actorUserId: string, db: PrismaClient = prisma): Promise<RoleDefaultSnapshot> {
  // Binding the physical approved receipts inside the write service prevents a
  // fabricated source hash from certifying arbitrary chapter metadata.
  const draft = prepareCanonicalRoleDefaultDraft(source.roleJson, source.mappingJson);
  return serializable(db, async (tx) => {
    await requireActiveSuperAdmin(tx, actorUserId); await lockSettings(tx);
    const existing = await tx.roleDefaultVersion.findUnique({ where: { versionNumber: 1 }, include: includeSnapshot });
    if (existing) {
      if (existing.manifestHash !== createRoleDefaultManifestHash(draft) || existing.sourceKind !== "CANONICAL_CHAPTER") throw new RoleDefaultError("Role defaults were already initialized from a different reviewed source.", 409);
      return snapshotOf(existing); // Never reset a later published active pointer.
    }
    if (await tx.roleDefaultVersion.count()) throw new RoleDefaultError("Role defaults require administrator recovery before initial setup.", 409);
    const accepted = await insertSnapshot(tx, draft, { versionNumber: 1, actorUserId, sourceKind: "CANONICAL_CHAPTER", sourceReference: "kronos" });
    await tx.platformSettings.update({ where: { id: "singleton" }, data: { activeRoleDefaultVersionId: accepted.versionId, updatedBy: actorUserId } });
    return accepted;
  });
}
/**
 * First-time setup: creates defaults version 1 from the built-in role catalog and makes it the active version.
 * Only where NO version exists at all; otherwise it refuses with 409 and changes nothing. Never edits a version.
 */
export async function initializeRoleDefaultsFromCatalog(actorUserId: string, db: PrismaClient = prisma): Promise<RoleDefaultSnapshot> {
  const draft = buildCatalogRoleDefaultDraft();
  return serializable(db, async (tx) => {
    await requireActiveSuperAdmin(tx, actorUserId); await lockSettings(tx);
    const settings = await tx.platformSettings.findUnique({ where: { id: "singleton" }, select: { activeRoleDefaultVersionId: true } });
    if (settings?.activeRoleDefaultVersionId) throw new RoleDefaultError("Role defaults are already configured.", 409);
    if (await tx.roleDefaultVersion.count()) throw new RoleDefaultError("Role defaults require administrator recovery before initial setup.", 409);
    const accepted = await insertSnapshot(tx, draft, { versionNumber: 1, actorUserId,
      sourceKind: CATALOG_ROLE_DEFAULT_SOURCE_KIND, sourceReference: CATALOG_ROLE_DEFAULT_SOURCE_REFERENCE });
    await tx.platformSettings.update({ where: { id: "singleton" }, data: { activeRoleDefaultVersionId: accepted.versionId, updatedBy: actorUserId } });
    return accepted;
  });
}
export async function publishRoleDefaults(input: PublishRoleDefaultsInput, actorUserId: string, db: PrismaClient = prisma): Promise<RoleDefaultSnapshot> {
  const { baseVersionId, ...draft } = roleDefaultPublishSchema.parse(input);
  return serializable(db, async (tx) => {
    await requireActiveSuperAdmin(tx, actorUserId); await lockSettings(tx);
    const active = await getActiveRoleDefaults(tx);
    if (!active) throw new RoleDefaultError("Role defaults have not been configured. Complete the reviewed initial setup.", 503);
    if (active.versionId !== baseVersionId) throw new RoleDefaultError("Defaults changed. Review the latest version before publishing.", 409);
    if (active.sourceManifestHash !== draft.sourceManifestHash) throw new RoleDefaultError("The approved source receipt cannot be changed by the editor.", 400);
    const maximum = await tx.roleDefaultVersion.aggregate({ _max: { versionNumber: true } });
    const accepted = await insertSnapshot(tx, draft, { versionNumber: (maximum._max.versionNumber ?? 0) + 1,
      actorUserId, sourceKind: "PLATFORM_EDITOR", sourceReference: active.versionId });
    const moved = await tx.platformSettings.updateMany({ where: { id: "singleton", activeRoleDefaultVersionId: baseVersionId },
      data: { activeRoleDefaultVersionId: accepted.versionId, updatedBy: actorUserId } });
    if (moved.count !== 1) throw new RoleDefaultError("Defaults changed. Review the latest version before publishing.", 409);
    return accepted;
  });
}

export type CopiedRoleDefaults = { versionId: string; roleCount: number; mappingCount: number; blueprintCount: number };

/** Only call immediately after inserting Chapter in this same transaction. */
export async function copyActiveRoleDefaults(tx: Prisma.TransactionClient, chapterId: string): Promise<CopiedRoleDefaults> {
  // Prisma stores createdAt as UTC timestamp without time zone; compare like types in every SQL session timezone.
  const creation = await tx.$queryRaw<{ fresh: boolean; inserted: boolean }[]>`
    SELECT ("createdAt" >= date_trunc('milliseconds', transaction_timestamp() AT TIME ZONE 'UTC')) AS fresh,
      (xmin::text::bigint = (txid_current() % 4294967296)) AS inserted
    FROM "Chapter" WHERE "id" = ${chapterId} FOR UPDATE`;
  const chapter = await tx.chapter.findUnique({ where: { id: chapterId }, select: { roleDefaultVersionId: true } });
  if (!chapter || creation.length !== 1 || !creation[0].fresh || !creation[0].inserted || chapter.roleDefaultVersionId) {
    throw new RoleDefaultError("Role defaults can be copied only to a new chapter in its creation transaction.", 409);
  }
  const [roles, mappings, assignments, members] = await Promise.all([
    tx.roleDefinition.count({ where: { chapterId } }), tx.roleSlideMapping.count({ where: { chapterId } }),
    tx.chapterDesignation.count({ where: { chapterId } }), tx.member.count({ where: { chapterId } }),
  ]);
  if (roles || mappings || assignments || members) throw new RoleDefaultError("New chapter already contains role or member data. Creation was not changed.", 409);
  const active = await getActiveRoleDefaults(tx);
  if (!active) throw new RoleDefaultError("Role defaults have not been configured. Contact the platform administrator and retry creation.", 503);
  const enabled = active.templates.filter((role) => role.isEnabled);
  const copies = enabled.map((role) => ({ id: randomUUID(), policy: role }));

  // Fresh chapters receive neutral local catalog rows. Existing chapter sync
  // remains in its current owner; this service cannot target those chapters.
  const existingSlides = await tx.slideDefinition.findMany({ where: { chapterId }, select: { slideKey: true, slideType: true, isArchived: true } });
  const ownedCatalog = new Map(existingSlides.map((slide) => [slide.slideKey, slide]));
  for (const policy of enabled) for (const mapping of policy.mappings) {
    const existing = ownedCatalog.get(mapping.slideKey);
    if (existing && (existing.slideType !== "DESIGNATION" || existing.isArchived)) throw new RoleDefaultError("New chapter contains a conflicting slide definition. Creation was not changed.", 409);
  }
  const catalogCopies = SLIDE_CATALOG.filter((slide) => !ownedCatalog.has(slide.id)).map((slide, index) => ({
    chapterId, slideKey: slide.id, label: slide.label, slideType: slide.type, section: slide.section,
    templateKey: slide.templateKey ?? "", displayOrder: index + 1, isEnabled: DEFAULT_STARTER_SLIDE_KEYS.has(slide.id), isCustom: false, config: {},
  }));
  if (catalogCopies.length) await tx.slideDefinition.createMany({ data: catalogCopies });
  if (active.blueprints.length) await tx.slideDefinition.createMany({ data: active.blueprints.map((entry) => ({
    chapterId, slideKey: entry.slideKey, label: entry.name, slideType: entry.type, section: "custom",
    templateKey: "", displayOrder: entry.displayOrder, isEnabled: false, isCustom: true, config: entry.config as Prisma.InputJsonValue,
  })) });
  if (copies.length) await tx.roleDefinition.createMany({ data: copies.map(({ id, policy }) => ({
    id, chapterId, slug: policy.slug, defaultTemplateSlug: policy.slug, name: policy.name,
    displayOrder: policy.displayOrder, isActive: true, allowMultiple: policy.allowMultiple, frequency: policy.frequency,
    displayMode: policy.displayMode, maxPerSlide: policy.maxPerSlide, maxSlidePages: policy.maxSlidePages, mappingRevision: 0,
  })) });
  const newMappings = copies.flatMap(({ id, policy }) => policy.mappings.map((mapping) => ({
    roleDefinitionId: id, chapterId, slideId: mapping.slideKey, templateKey: mapping.templateKey,
    displayOrder: mapping.displayOrder, displayMode: mapping.displayMode,
  })));
  if (newMappings.length) await tx.roleSlideMapping.createMany({ data: newMappings });
  await tx.chapter.update({ where: { id: chapterId }, data: { roleDefaultVersionId: active.versionId } });
  return { versionId: active.versionId, roleCount: copies.length, mappingCount: newMappings.length, blueprintCount: active.blueprints.length };
}
