import { randomUUID } from 'node:crypto';
import { Prisma, PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma as db } from '../prisma';
import { hashStatsSnapshot, readStatsSnapshot, saveCentralStats, updateChapterStats, writeStatsChangeHistory } from '../stats-change-history';

// Run with DATABASE_URL/K61_DB_URL using k61_t2_runtime; setup alone uses the
// owned scratch database's k61 administrator. Never use a deployed database.
const url = process.env.K61_DB_URL;
const rows = (value: string) => [{ value, label: 'Guard fixture', icon: 'chapters' as const }];
const keys = ['slide_28_global_stats', 'slide_29_india_stats', 'slide_28_global_stats__2', 'slide_29_india_stats__clone_3__2'];
let admin: PrismaClient;
const snapshot = async () => ({
  slides: await db.slideDefinition.findMany({ where: { chapterId: { in: ['k61-t2-a', 'k61-t2-b'] } }, orderBy: { id: 'asc' } }),
  central: await db.platformSettings.findMany({ orderBy: { id: 'asc' } }),
  history: await db.statsChangeHistory.findMany({ orderBy: { id: 'asc' } }),
});
const refused = async (action: (tx: Prisma.TransactionClient) => Promise<unknown>) => {
  const before = await snapshot();
  let accepted = false;
  await expect(db.$transaction(async tx => {
    await action(tx);
    await tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE');
    accepted = true;
    throw new Error('ROLLBACK_ACCEPTED_BYPASS');
  })).rejects.toThrow();
  expect(accepted, 'bypass was accepted by all database constraints').toBe(false);
  expect(await snapshot()).toEqual(before);
};

describe.skipIf(!url)('K61 nonowner database bypass regressions', () => {
  beforeAll(async () => {
    const parsed = new URL(url!);
    if (parsed.hostname !== '127.0.0.1' || !parsed.pathname.startsWith('/k61_') || parsed.username !== 'k61_t2_runtime') throw new Error('Owned local nonowner fixture required');
    parsed.username = 'k61';
    admin = new PrismaClient({ datasources: { db: { url: parsed.toString() } } });
    if (!(await admin.$queryRaw<Array<{ exists: number }>>`SELECT 1 AS exists FROM pg_roles WHERE rolname = 'k61_t2_runtime'`).length) {
      await admin.$executeRawUnsafe('CREATE ROLE k61_t2_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT');
    }
    await admin.$executeRawUnsafe('GRANT USAGE ON SCHEMA public TO k61_t2_runtime');
    await admin.$executeRawUnsafe('GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA public TO k61_t2_runtime');
    await admin.user.create({ data: { id: 'k61-t2-super', email: ['guard', 'k61.invalid'].join('@'), passwordHash: 'disabled-fixture', firstName: 'Fixture', lastName: 'Guard', role: 'SUPER_ADMIN' } });
    for (const suffix of ['a', 'b']) await admin.chapter.create({ data: { id: `k61-t2-${suffix}`, slug: `k61-t2-${suffix}`, name: 'Guard fixture' } });
    for (const [index, slideKey] of [...keys, 'unrelated'].entries()) await admin.slideDefinition.create({ data: {
      id: `k61-t2-slide-${index}`, chapterId: 'k61-t2-a', slideKey, label: 'Guard fixture', slideType: 'DATA_DRIVEN', section: 'Stats', templateKey: 'stats', config: {},
    } });
  });
  afterAll(async () => { await db.$disconnect(); await admin?.$disconnect(); });

  it('runs as a nonowner without superuser privileges', async () => {
    const [role] = await db.$queryRaw<Array<{ superuser: boolean; owns: boolean }>>`SELECT r.rolsuper AS superuser, c.relowner = r.oid AS owns FROM pg_roles r CROSS JOIN pg_class c WHERE r.rolname = current_user AND c.oid = '"SlideDefinition"'::regclass`;
    expect(role).toEqual({ superuser: false, owns: false });
  });

  // Removing the identity-change branch must make each of these writes commit.
  it.each(keys.map((key, index) => [key, index] as const))('refuses rename away from protected key %s', async (_key, index) => {
    await refused(tx => tx.slideDefinition.update({ where: { id: `k61-t2-slide-${index}` }, data: { slideKey: `unrelated-${index}` } }));
  });
  it.each(keys)('refuses rename into protected key %s', async slideKey => {
    await refused(tx => tx.slideDefinition.update({ where: { id: 'k61-t2-slide-4' }, data: { chapterId: 'k61-t2-b', slideKey } }));
  });
  it.each([
    { chapterId: 'k61-t2-b' }, { isArchived: true }, { archivedAt: new Date('2026-10-18T00:00:00Z') }, { archiveBatchId: 'hidden' },
  ])('refuses moving or archiving a stats row without protocol: %j', async data => {
    await refused(tx => tx.slideDefinition.update({ where: { id: 'k61-t2-slide-0' }, data }));
  });
  it('refuses the complete rename/rewrite/rename-back attack atomically', async () => {
    await refused(async tx => {
      await tx.slideDefinition.update({ where: { id: 'k61-t2-slide-0' }, data: { slideKey: 'temporarily-unrelated' } });
      await tx.slideDefinition.update({ where: { id: 'k61-t2-slide-0' }, data: { config: { stats: rows('bypass') } } });
      await tx.slideDefinition.update({ where: { id: 'k61-t2-slide-0' }, data: { slideKey: keys[0] } });
    });
  });
  it('allows legitimate chapter and central protocol saves under the nonowner role', async () => {
    const before = await db.statsChangeHistory.count();
    await db.$transaction(tx => updateChapterStats(tx, {
      id: 'k61-t2-slide-0', chapterId: 'k61-t2-a', expectedRevision: 0, actorRef: 'k61-t2-super', where: { id: 'k61-t2-slide-0' },
      data: { config: { hasOverride: true, stats: rows('protocol') } }, reauthorize: async () => true,
    }));
    const current = await db.platformSettings.findUnique({ where: { id: 'singleton' } });
    const saved = await saveCentralStats({ expectedRevision: current?.centralStatsVersion ?? 0, globalStats: rows('protocol') }, 'k61-t2-super');
    expect(saved.revision).toBe((current?.centralStatsVersion ?? 0) + 1);
    expect(await db.statsChangeHistory.count()).toBe(before + 2);
  });

  // Removing either central destruction trigger must allow the operation.
  it('refuses deleting and recreating the singleton with an empty revision', async () => {
    await refused(async tx => {
      await tx.platformSettings.delete({ where: { id: 'singleton' } });
      await tx.platformSettings.create({ data: { id: 'singleton' } });
    });
  });
  it('refuses truncating central settings', async () => {
    await refused(tx => tx.$executeRawUnsafe('TRUNCATE "PlatformSettings" CASCADE'));
  });

  // Disabling the history INSERT validation must admit these fabricated rows.
  it.each(['CENTRAL', 'CHAPTER'] as const)('refuses a constraint-valid FUTURE history INSERT for %s', async scope => {
    await refused(async tx => {
      const central = scope === 'CENTRAL';
      const current = central
        ? (await tx.platformSettings.findUniqueOrThrow({ where: { id: 'singleton' } })).centralStatsVersion!
        : (await tx.slideDefinition.findUniqueOrThrow({ where: { id: 'k61-t2-slide-0' } })).statsConfigVersion!;
      const value = await readStatsSnapshot(tx, central ? 'singleton' : 'k61-t2-slide-0', central);
      await writeStatsChangeHistory(tx, { ...(central ? {} : { chapterId: 'k61-t2-a', slideDefinitionId: 'k61-t2-slide-0' }), actorRef: 'k61-t2-super', beforeRevision: current + 1, afterRevision: current + 2, beforeSnapshot: value, afterSnapshot: value, changedGroups: [central ? 'GLOBAL' : 'CHAPTER_STATS'] });
    });
  });
  it('refuses reserving the very next revision without a stats write', async () => {
    await refused(async tx => {
      const current = (await tx.slideDefinition.findUniqueOrThrow({ where: { id: 'k61-t2-slide-0' } })).statsConfigVersion!;
      const value = await readStatsSnapshot(tx, 'k61-t2-slide-0', false);
      await writeStatsChangeHistory(tx, { chapterId: 'k61-t2-a', slideDefinitionId: 'k61-t2-slide-0', actorRef: 'k61-t2-super', beforeRevision: current, afterRevision: current + 1, beforeSnapshot: value, afterSnapshot: value, changedGroups: ['CHAPTER_STATS'] });
    });
  });

  // Privileged fixture setup simulates a history row committed before the save;
  // the application-equivalent writer must not be able to reuse it.
  it.each(['CENTRAL', 'CHAPTER'] as const)('refuses reusing matching history from a prior transaction for %s', async scope => {
    const central = scope === 'CENTRAL';
    const id = randomUUID();
    const revision = central ? (await db.platformSettings.findUniqueOrThrow({ where: { id: 'singleton' } })).centralStatsVersion! : 0;
    const value = await db.$transaction(tx => readStatsSnapshot(tx, central ? 'singleton' : 'k61-t2-slide-1', central));
    await admin.$transaction(async tx => {
      await tx.$executeRawUnsafe('ALTER TABLE "StatsChangeHistory" DISABLE TRIGGER USER');
      const hash = hashStatsSnapshot(value);
      await tx.statsChangeHistory.create({ data: { id, schemaVersion: 1, scopeKind: scope, scopeKey: central ? 'CENTRAL:singleton' : 'CHAPTER:k61-t2-a:k61-t2-slide-1', chapterId: central ? null : 'k61-t2-a', slideDefinitionId: central ? null : 'k61-t2-slide-1', actorKind: 'USER', actorRef: 'fixture', operationRef: id, beforeRevision: revision, afterRevision: revision + 1, beforeSnapshot: JSON.parse(value), afterSnapshot: JSON.parse(value), beforeHash: hash, afterHash: hash, changedGroups: [central ? 'GLOBAL' : 'CHAPTER_STATS'] } });
      await tx.$executeRawUnsafe('ALTER TABLE "StatsChangeHistory" ENABLE TRIGGER USER');
    });
    await refused(tx => central
      ? tx.platformSettings.update({ where: { id: 'singleton' }, data: { centralStatsVersion: revision + 1 } })
      : tx.slideDefinition.update({ where: { id: 'k61-t2-slide-1' }, data: { statsConfigVersion: revision + 1 } }));
  });
  it.each([
    'UPDATE "StatsChangeHistory" SET "actorRef" = \'fabricated\'',
    'DELETE FROM "StatsChangeHistory"', 'TRUNCATE "StatsChangeHistory"',
    'ALTER TABLE "StatsChangeHistory" DISABLE TRIGGER USER',
    'ALTER TABLE "PlatformSettings" DISABLE TRIGGER USER',
    'ALTER TABLE "SlideDefinition" DISABLE TRIGGER USER',
  ])('retains nonowner history and trigger protection: %s', async command => {
    await refused(tx => tx.$executeRawUnsafe(command));
  });
});
