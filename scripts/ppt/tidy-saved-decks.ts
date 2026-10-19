/** Offline staging operator tool. No dotenv, no automatic writes, no external services. */
import { Prisma, PrismaClient } from '@prisma/client';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { canonicalHash } from './clone-conversion-core.mjs';
import { writeDurableJson } from './clone-conversion-store.ts';
import { buildTidyPlan, parseTidyArgs, tidySummary } from './tidy-saved-decks-core.mjs';
import { assertDbIdentity, dbIdentitySummary, guardDbTarget, parseDbTargetFlags, readDbIdentity } from './db-target-guard.mjs';

type Db = PrismaClient | Prisma.TransactionClient;
const wire = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
export async function loadTidyState(db: Db, chapterId: string) {
  const chapter = await db.chapter.findUniqueOrThrow({ where: { id: chapterId }, select: { id: true, slug: true } });
  const [definitions, sequences] = await Promise.all([
    db.slideDefinition.findMany({ where: { chapterId }, orderBy: { id: 'asc' } }),
    db.pptSequence.findMany({ where: { chapterId }, orderBy: { id: 'asc' } }),
  ]);
  return wire({ chapter, definitions, sequences });
}
type State = Awaited<ReturnType<typeof loadTidyState>>;
type Backup = { version: 1; kind: 'saved-deck-tidy'; identity: string; before: State; after: State; beforeHash: string; afterHash: string; backupHash: string };
function unsigned(backup: Backup) { const { backupHash: _hash, ...rest } = backup; return rest; }
async function chapterFor(db: Db, slug: string) {
  const chapter = await db.chapter.findUnique({ where: { slug }, select: { id: true, slug: true } });
  if (!chapter || chapter.slug !== slug) throw Error('Exact chapter identity not found');
  return chapter;
}
async function lockTidy(tx: Prisma.TransactionClient, chapterId: string) {
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR UPDATE`);
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "SlideDefinition" WHERE "chapterId" = ${chapterId} ORDER BY "id" FOR SHARE`);
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "PptSequence" WHERE "chapterId" = ${chapterId} ORDER BY "id" FOR UPDATE`);
}
export async function dryRunTidy(db: PrismaClient, slug: string, identity: string) {
  return db.$transaction(async tx => {
    const chapter = await chapterFor(tx, slug);
    return tidySummary(buildTidyPlan(await loadTidyState(tx, chapter.id), identity));
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 30_000 });
}
export async function applyTidy(db: PrismaClient, slug: string, identity: string, backupFile: string, planHash: string) {
  if (!/^[a-f0-9]{64}$/.test(planHash ?? '')) throw Error('APPLY requires --plan-hash from the reviewed dry run');
  return db.$transaction(async tx => {
    const chapter = await chapterFor(tx, slug);
    await lockTidy(tx, chapter.id);
    const before = await loadTidyState(tx, chapter.id);
    const plan = buildTidyPlan(before, identity);
    if (plan.planHash !== planHash) throw Error('Reviewed plan hash differs from current state; run and review a fresh dry run before APPLY');
    const changed = plan.decks.filter(deck => deck.changed);
    if (!changed.length) throw Error('Second APPLY refused: all saved decks are already in order; nothing to write');
    const after = wire(before);
    for (const deck of changed) after.sequences.find(row => row.id === deck.id)!.orderedSlideDefinitionIds = deck.afterOrder;
    const backup: Backup = { version: 1, kind: 'saved-deck-tidy', identity, before, after, beforeHash: canonicalHash(before), afterHash: canonicalHash(after), backupHash: '' };
    backup.backupHash = canonicalHash(unsigned(backup));
    // Exclusive, flushed before-image of EVERY deck, including already-ordered decks.
    await writeDurableJson(backupFile, backup);
    for (const deck of changed) {
      const old = before.sequences.find(row => row.id === deck.id)!;
      await tx.pptSequence.update({ where: { id: deck.id }, data: {
        orderedSlideDefinitionIds: deck.afterOrder,
        // This is part of membership semantics: newer enabled slides are implicit.
        updatedAt: new Date(old.updatedAt),
      } });
    }
    if (canonicalHash(await loadTidyState(tx, chapter.id)) !== backup.afterHash) throw Error('Post-APPLY state differs from the planned rewrite; transaction rolled back');
    return { updated: changed.length, total: plan.decks.length, planHash: plan.planHash, beforeHash: backup.beforeHash, afterHash: backup.afterHash, backupHash: backup.backupHash };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 45_000 });
}
function validateBackup(backup: Backup, slug: string, identity: string) {
  if (backup.version !== 1 || backup.kind !== 'saved-deck-tidy' || backup.identity !== identity
      || backup.before?.chapter?.slug !== slug || canonicalHash(unsigned(backup)) !== backup.backupHash
      || canonicalHash(backup.before) !== backup.beforeHash || canonicalHash(backup.after) !== backup.afterHash) throw Error('Backup identity/integrity mismatch');
  const expected = wire(backup.before);
  const plan = buildTidyPlan(expected, identity);
  for (const deck of plan.decks) expected.sequences.find(row => row.id === deck.id)!.orderedSlideDefinitionIds = deck.afterOrder;
  if (canonicalHash(expected) !== backup.afterHash) throw Error('Backup projection mismatch');
}
export async function undoTidy(db: PrismaClient, slug: string, identity: string, backupFile: string) {
  const backup = JSON.parse(await readFile(backupFile, 'utf8')) as Backup;
  validateBackup(backup, slug, identity);
  return db.$transaction(async tx => {
    const chapter = await chapterFor(tx, slug);
    if (chapter.id !== backup.before.chapter.id) throw Error('Chapter identity changed');
    await lockTidy(tx, chapter.id);
    const currentHash = canonicalHash(await loadTidyState(tx, chapter.id));
    if (currentHash === backup.beforeHash) return { restored: 0 };
    if (currentHash !== backup.afterHash) throw Error('UNDO refuses: deck or Slide Manager state changed after APPLY (drift)');
    for (const old of backup.before.sequences) {
      const { id, ...row } = old;
      await tx.pptSequence.update({ where: { id }, data: { ...row, orderedSlideDefinitionIds: row.orderedSlideDefinitionIds as Prisma.InputJsonValue,
        createdAt: new Date(row.createdAt), updatedAt: new Date(row.updatedAt) } });
    }
    if (canonicalHash(await loadTidyState(tx, chapter.id)) !== backup.beforeHash) throw Error('Exact UNDO verification failed; transaction rolled back');
    return { restored: backup.before.sequences.length, restoredHash: backup.beforeHash };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 45_000 });
}
export async function main(argv: string[]) {
  const targetFlags = parseDbTargetFlags(argv, process.env.EXPECT_DB_HOST);
  // Preserve target-guard precedence; validate APPLY's hash before DB creation.
  const args = targetFlags.identityOnly ? { mode: 'identity', chapter: '' } : parseTidyArgs(targetFlags.argv, { requirePlanHash: false });
  const url = process.env.DATABASE_URL;
  if (!url) throw Error('Explicit DATABASE_URL required; .env is never loaded');
  const target = guardDbTarget(url, { mode: args.mode, expectHost: targetFlags.expectHost });
  if (!target.allow) throw Error(target.reason);
  if (args.mode === 'apply') parseTidyArgs(targetFlags.argv);
  if (!targetFlags.identityOnly && !targetFlags.expectDbIdentity) throw Error('Operation requires --expect-db-identity <hash> recorded on STAGING with --identity.');
  const db = new PrismaClient({ datasources: { db: { url } } });
  try {
    const actual = await readDbIdentity(db);
    console.log(JSON.stringify(dbIdentitySummary(actual)));
    assertDbIdentity(actual, targetFlags.expectDbIdentity, args.mode);
    if (targetFlags.identityOnly) return;
    const identity = actual.dbIdentity;
    if (args.mode === 'apply') console.log(JSON.stringify(await applyTidy(db, args.chapter, identity, path.resolve(args.backup!), args.planHash!), null, 2));
    else if (args.mode === 'undo') console.log(JSON.stringify(await undoTidy(db, args.chapter, identity, path.resolve(args.undo!)), null, 2));
    else console.log(JSON.stringify(await dryRunTidy(db, args.chapter, identity), null, 2));
  } finally { await db.$disconnect(); }
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error instanceof Error && !('clientVersion' in error) ? error.message : 'Saved-deck operation failed; no successful transaction was committed');
    process.exitCode = 1;
  });
}
