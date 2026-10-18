/** Scoped DB/file operations for the offline conversion CLI and disposable-fixture tests. */
import { Prisma, type PrismaClient, type SlideDefinition, type RoleSlideMapping } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { open, readFile } from 'node:fs/promises';
import { buildConversionPlan, canonicalHash, hasProtectedStats, type ConversionOptions, type ConversionPlan } from './clone-conversion-core.mjs';

type Db = PrismaClient | Prisma.TransactionClient;
const wire = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
export async function loadConversionState(db: Db, chapterId: string) {
  const chapter = await db.chapter.findUniqueOrThrow({ where: { id: chapterId } });
  const [definitions, mappings, roles, designations, layouts, sequences, members, theme, nullableJsonNullRows] = await Promise.all([
    db.slideDefinition.findMany({ where: { chapterId }, orderBy: { id: 'asc' } }),
    db.roleSlideMapping.findMany({ where: { chapterId }, orderBy: { id: 'asc' } }),
    db.roleDefinition.findMany({ where: { chapterId }, orderBy: { id: 'asc' } }),
    db.chapterDesignation.findMany({ where: { chapterId }, orderBy: [{ order: 'asc' }, { id: 'asc' }] }),
    db.masterLayout.findMany({ where: { chapterId }, orderBy: { id: 'asc' } }),
    db.pptSequence.findMany({ where: { chapterId }, orderBy: { id: 'asc' } }),
    db.member.findMany({ where: { chapterId }, include: { profile: true }, orderBy: { id: 'asc' } }),
    db.chapterTheme.findUnique({ where: { chapterId } }),
    db.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT "id" FROM "SlideDefinition" WHERE "chapterId" = ${chapterId} AND "appliedLayoutSnapshot" = 'null'::jsonb ORDER BY "id"`),
  ]);
  return wire({ chapter, definitions, mappings, roles, designations, layouts, sequences, members, theme, nullableJsonNullIds: nullableJsonNullRows.map(row => row.id) });
}
type State = Awaited<ReturnType<typeof loadConversionState>>;
export type ConversionReport = { version: 1; identity: string; createdAt: string; state: State; stateHash: string; catalog: unknown[]; catalogHash: string; plan: ConversionPlan; reportHash: string };
type TouchedState = { rows: SlideDefinition[]; mappings: RoleSlideMapping[]; nullableJsonNullIds: string[] };
type Backup = { version: 2; batchId: string; identity: string; chapterId: string; chapterSlug: string; reportHash: string; beforeStateHash: string; afterStateHash: string; before: TouchedState; after: TouchedState; roots: SlideDefinition[]; roles: State['roles']; backupHash: string };

const unsigned = <T extends object>(value: T, key: keyof T) => { const copy = { ...value }; delete copy[key]; return copy; };
export async function createConversionReport(db: PrismaClient, slug: string, catalog: unknown[], identity: string, options: ConversionOptions = {}): Promise<ConversionReport> {
  return db.$transaction(async tx => {
    const chapter = await tx.chapter.findUnique({ where: { slug } });
    if (!chapter || chapter.slug !== slug) throw Error('Exact chapter identity not found.');
    const state = await loadConversionState(tx, chapter.id);
    const report: ConversionReport = { version: 1, identity, createdAt: new Date().toISOString(), state, stateHash: canonicalHash(state), catalog, catalogHash: canonicalHash(catalog), plan: buildConversionPlan(state, catalog, options), reportHash: '' };
    report.reportHash = canonicalHash(unsigned(report, 'reportHash'));
    return report;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 30_000 });
}

/** O_EXCL, full flush and read-back verification precede every DB mutation. */
export async function writeDurableJson(filename: string, value: unknown) {
  const data = JSON.stringify(value, null, 2) + '\n';
  const handle = await open(filename, 'wx', 0o600);
  try { await handle.writeFile(data, 'utf8'); await handle.sync(); } finally { await handle.close(); }
  const persisted = await readFile(filename, 'utf8');
  if (persisted !== data || canonicalHash(JSON.parse(persisted)) !== canonicalHash(value)) throw Error('Backup read-back validation failed. No mutation is permitted.');
}
function validateReport(report: ConversionReport, catalog: unknown[], identity: string) {
  if (report.version !== 1 || report.identity !== identity) throw Error('Report database identity/scope mismatch.');
  if (canonicalHash(unsigned(report, 'reportHash')) !== report.reportHash || canonicalHash(report.state) !== report.stateHash || canonicalHash(catalog) !== report.catalogHash || canonicalHash(report.catalog) !== report.catalogHash) throw Error('Report integrity or catalog drift. Generate a new report.');
  if (canonicalHash(buildConversionPlan(report.state, catalog, report.plan.options)) !== canonicalHash(report.plan)) throw Error('Report plan changed. Generate a new report.');
}
async function lockScope(tx: Prisma.TransactionClient, chapterId: string) {
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR UPDATE`);
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "RoleDefinition" WHERE "chapterId" = ${chapterId} ORDER BY "id" FOR UPDATE`);
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "SlideDefinition" WHERE "chapterId" = ${chapterId} ORDER BY "id" FOR UPDATE`);
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "RoleSlideMapping" WHERE "chapterId" = ${chapterId} ORDER BY "id" FOR UPDATE`);
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "ChapterDesignation" WHERE "chapterId" = ${chapterId} ORDER BY "id" FOR SHARE`);
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Member" WHERE "chapterId" = ${chapterId} ORDER BY "id" FOR SHARE`);
  await tx.$queryRaw(Prisma.sql`SELECT p."id" FROM "MemberProfile" p JOIN "Member" m ON m."id" = p."memberId" WHERE m."chapterId" = ${chapterId} ORDER BY p."id" FOR SHARE OF p`);
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "MasterLayout" WHERE "chapterId" = ${chapterId} ORDER BY "id" FOR SHARE`);
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "PptSequence" WHERE "chapterId" = ${chapterId} ORDER BY "id" FOR SHARE`);
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "ChapterTheme" WHERE "chapterId" = ${chapterId} FOR SHARE`);
}
function touch(state: State, ids: string[], keys: string[]): TouchedState {
  return { rows: state.definitions.filter(row => ids.includes(row.id)), mappings: state.mappings.filter(row => keys.includes(row.slideId)), nullableJsonNullIds: state.nullableJsonNullIds.filter(id => ids.includes(id)) };
}
function projectedRow(row: SlideDefinition, rootId: string, timestamp: Date): SlideDefinition {
  return wire({ ...row, copyOfSlideId: rootId, config: {}, masterLayoutId: null, appliedLayoutSnapshot: null, updatedAt: timestamp });
}
function rowData(row: SlideDefinition, snapshotIsJsonNull = false): Prisma.SlideDefinitionUncheckedUpdateInput {
  const { id: _id, ...data } = row;
  return { ...data, createdAt: new Date(row.createdAt), updatedAt: new Date(row.updatedAt), archivedAt: row.archivedAt ? new Date(row.archivedAt) : null,
    config: row.config === null ? Prisma.JsonNull : row.config as Prisma.InputJsonValue,
    appliedLayoutSnapshot: row.appliedLayoutSnapshot === null ? snapshotIsJsonNull ? Prisma.JsonNull : Prisma.DbNull : row.appliedLayoutSnapshot as Prisma.InputJsonValue };
}

export async function applyConversionReport(db: PrismaClient, report: ConversionReport, catalog: unknown[], identity: string, backupFile: string) {
  validateReport(report, catalog, identity);
  return db.$transaction(async tx => {
    const { id: chapterId, slug } = report.state.chapter;
    await lockScope(tx, chapterId);
    const state = await loadConversionState(tx, chapterId);
    if (state.chapter.slug !== slug) throw Error('Chapter identity changed.');
    const candidates = report.plan.candidates.filter(candidate => candidate.eligible && candidate.status === 'identical');
    if (!candidates.length) throw Error('No eligible identical pairs; APPLY refused. Already linked rows are not applied twice.');
    const ids = candidates.map(candidate => candidate.copyId); const keys = candidates.map(candidate => candidate.copyKey);
    const rootIds = [...new Set(candidates.map(candidate => candidate.rootId!))];
    const before = touch(report.state, ids, keys);
    if (candidates.some(candidate => state.definitions.find(row => row.id === candidate.copyId)?.copyOfSlideId)) throw Error('Second APPLY refused: a candidate is already linked.');
    if (canonicalHash(state) !== report.stateHash) throw Error('Report/application drift: chapter data changed. Generate a new read-only report.');
    if (state.definitions.some(row => (ids.includes(row.id) || rootIds.includes(row.id)) && hasProtectedStats(row))) throw Error('Protected stats row: conversion refuses whole-config writes.');
    const timestamp = new Date();
    const after: TouchedState = { rows: before.rows.map(row => projectedRow(row, candidates.find(candidate => candidate.copyId === row.id)!.rootId!, timestamp)), mappings: [], nullableJsonNullIds: [] };
    const projected = wire(state);
    projected.definitions = projected.definitions.map(row => after.rows.find(next => next.id === row.id) ?? row);
    projected.mappings = projected.mappings.filter(row => !keys.includes(row.slideId));
    projected.nullableJsonNullIds = projected.nullableJsonNullIds.filter(id => !ids.includes(id));
    const backup: Backup = { version: 2, batchId: randomUUID(), identity, chapterId, chapterSlug: slug, reportHash: report.reportHash,
      beforeStateHash: report.stateHash, afterStateHash: canonicalHash(projected), before, after, roots: state.definitions.filter(row => rootIds.includes(row.id)), roles: state.roles.filter(role => before.mappings.some(mapping => mapping.roleDefinitionId === role.id)), backupHash: '' };
    backup.backupHash = canonicalHash(unsigned(backup, 'backupHash'));
    validateBackup(backup, slug, identity);
    await writeDurableJson(backupFile, backup);
    // Only copy mapping rows are removed. Originals, role revisions, orders,
    // switches, labels, asset files and all differing rows stay intact.
    await tx.roleSlideMapping.deleteMany({ where: { chapterId, slideId: { in: keys } } });
    for (const candidate of candidates) await tx.slideDefinition.update({ where: { id: candidate.copyId }, data: {
      copyOfSlideId: candidate.rootId, config: {}, masterLayoutId: null, appliedLayoutSnapshot: Prisma.DbNull, updatedAt: timestamp,
    } });
    const actual = await loadConversionState(tx, chapterId);
    if (canonicalHash(actual) !== backup.afterStateHash || canonicalHash(touch(actual, ids, keys)) !== canonicalHash(after)) throw Error('Post-apply state differs from the durable backup contract. Transaction rolled back.');
    return { converted: candidates.length, noop: false, backupFile, backupHash: backup.backupHash, beforeHash: backup.beforeStateHash, afterHash: backup.afterStateHash };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 45_000 });
}

function validateBackup(backup: Backup, slug: string, identity: string) {
  if (backup.version !== 2 || backup.identity !== identity || backup.chapterSlug !== slug || canonicalHash(unsigned(backup, 'backupHash')) !== backup.backupHash || !/^[a-f0-9]{64}$/.test(backup.beforeStateHash) || !/^[a-f0-9]{64}$/.test(backup.afterStateHash)) throw Error('Backup integrity/identity/scope mismatch.');
  if ([...(backup.before?.rows ?? []), ...(backup.roots ?? [])].some(hasProtectedStats)) throw Error('Protected stats backup: whole-config restoration refused.');
  if (!Array.isArray(backup.roots) || !Array.isArray(backup.roles) || backup.roots.some(root => root.chapterId !== backup.chapterId || root.copyOfSlideId || root.isArchived)
    || backup.roles.some(role => role.chapterId !== backup.chapterId)
    || !Array.isArray(backup.before?.nullableJsonNullIds) || !Array.isArray(backup.after?.nullableJsonNullIds)
    || backup.after.nullableJsonNullIds.length || backup.before.nullableJsonNullIds.some(id => !backup.before.rows.some(row => row.id === id))) throw Error('Backup dependency scope is invalid.');
  if (!backup.before?.rows?.length || backup.before.rows.some(row => row.chapterId !== backup.chapterId) || backup.before.mappings.some(row => row.chapterId !== backup.chapterId || !backup.before.rows.some(slide => slide.slideKey === row.slideId)) || backup.after.rows.length !== backup.before.rows.length || backup.after.mappings.length) throw Error('Backup row scope is invalid.');
  if (backup.before.mappings.some(row => !backup.roles.some(role => role.id === row.roleDefinitionId))) throw Error('Backup mapping role scope is invalid.');
  for (const rows of [backup.before.rows, backup.after.rows, backup.before.mappings, backup.roots, backup.roles]) {
    if (new Set(rows.map(row => row.id)).size !== rows.length) throw Error('Ambiguous backup row identity.');
  }
  if (new Set(backup.before.rows.map(row => row.slideKey)).size !== backup.before.rows.length || backup.before.rows.some(row => row.copyOfSlideId)) throw Error('Ambiguous backup original identity.');
  for (const before of backup.before.rows) {
    const after = backup.after.rows.find(row => row.id === before.id);
    if (!after || !after.copyOfSlideId || !backup.roots.some(root => root.id === after.copyOfSlideId && root.chapterId === backup.chapterId) || canonicalHash(after) !== canonicalHash(projectedRow(before, after.copyOfSlideId, new Date(after.updatedAt)))) throw Error('Backup conversion projection is invalid.');
  }
}
export async function rollbackConversion(db: PrismaClient, backupFile: string, slug: string, identity: string) {
  const backup = JSON.parse(await readFile(backupFile, 'utf8')) as Backup;
  validateBackup(backup, slug, identity);
  return db.$transaction(async tx => {
    await lockScope(tx, backup.chapterId);
    const state = await loadConversionState(tx, backup.chapterId);
    if (state.chapter.slug !== slug) throw Error('Chapter identity changed.');
    const ids = backup.before.rows.map(row => row.id); const keys = backup.before.rows.map(row => row.slideKey);
    const current = touch(state, ids, keys);
    if (canonicalHash(state) === backup.beforeStateHash) return { restored: 0, noop: true };
    // Hash every row in the chapter snapshot, including the complete copy graph.
    // This intentionally refuses unrelated changes too, instead of overwriting.
    if (canonicalHash(state) !== backup.afterStateHash) throw Error('Chapter/descendant state changed after APPLY; UNDO refuses drift.');
    if (canonicalHash(current) !== canonicalHash(backup.after) || canonicalHash(state.definitions.filter(row => backup.roots.some(root => root.id === row.id))) !== canonicalHash(backup.roots)
      || canonicalHash(state.roles.filter(role => backup.roles.some(before => before.id === role.id))) !== canonicalHash(backup.roles)) throw Error('Newer row, root, role or mapping state changed after Apply. Rollback would overwrite it.');
    const foreignMappingIdentity = await tx.roleSlideMapping.findMany({ where: { id: { in: backup.before.mappings.map(row => row.id) } } });
    if (foreignMappingIdentity.length) throw Error('Mapping identity was reused; rollback refuses overwrite.');
    for (const row of backup.before.rows) await tx.slideDefinition.update({ where: { id: row.id }, data: rowData(row, backup.before.nullableJsonNullIds.includes(row.id)) });
    if (backup.before.mappings.length) await tx.roleSlideMapping.createMany({ data: backup.before.mappings.map(row => ({ ...row, createdAt: new Date(row.createdAt), updatedAt: new Date(row.updatedAt) })) });
    if (canonicalHash(await loadConversionState(tx, backup.chapterId)) !== backup.beforeStateHash) throw Error('Rollback inverse verification failed. Transaction rolled back.');
    return { restored: ids.length, noop: false, restoredHash: backup.beforeStateHash };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 45_000 });
}
