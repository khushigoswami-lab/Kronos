import { createHash, randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { expectedStatsRevisionSchema, isStatsSlideKey, statsGroupSchema, statsTitleSchema, updateCentralStatsSchema, StatsConfigError, type UpdateCentralStatsInput } from './central-stats-resolver';

type Tx = Prisma.TransactionClient;
export function hashStatsSnapshot(canonical: string): string {
  if (Buffer.byteLength(canonical, 'utf8') > 262144) throw new StatsConfigError('STATS_SNAPSHOT_TOO_LARGE', 422);
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}
export function assertStatsRevision(expected: unknown, current: number): number {
  if (!expectedStatsRevisionSchema.safeParse(expected).success) throw new StatsConfigError('STATS_CONFIG_INVALID', 422);
  if (expected !== current) throw new StatsConfigError('STATS_VERSION_CONFLICT', 409);
  return current + 1;
}
async function missingSnapshot(tx: Tx, central: boolean): Promise<string> {
  const [row] = await tx.$queryRaw<Array<{ snapshot: string }>>`SELECT release1_stats_canonical(release1_stats_projection(NULL,${central},true)) AS snapshot`;
  return row.snapshot;
}
export async function readStatsSnapshot(tx: Tx, id: string, central: boolean): Promise<string> {
  const rows = central
    ? await tx.$queryRaw<Array<{ snapshot: string }>>`SELECT release1_stats_canonical(release1_stats_projection(jsonb_build_object('centralGlobalStats',"centralGlobalStats",'centralIndiaStats',"centralIndiaStats"),true)) AS snapshot FROM "PlatformSettings" WHERE "id" = ${id}`
    : await tx.$queryRaw<Array<{ snapshot: string }>>`SELECT release1_stats_canonical(release1_stats_projection("config",false)) AS snapshot FROM "SlideDefinition" WHERE "id" = ${id}`;
  return rows[0]?.snapshot ?? missingSnapshot(tx, central);
}
export async function writeStatsChangeHistory(tx: Tx, input: {
  chapterId?: string; slideDefinitionId?: string; actorRef: string; beforeRevision: number; afterRevision: number;
  beforeSnapshot: string; afterSnapshot: string; changedGroups: string[];
}): Promise<void> {
  const beforeHash = hashStatsSnapshot(input.beforeSnapshot), afterHash = hashStatsSnapshot(input.afterSnapshot);
  const central = !input.slideDefinitionId;
  const scopeKey = central ? 'CENTRAL:singleton' : `CHAPTER:${input.chapterId}:${input.slideDefinitionId}`;
  // Raw INSERT avoids RETURNING and never round-trips arbitrary JSON numerics.
  await tx.$executeRaw`INSERT INTO "StatsChangeHistory" ("id","schemaVersion","scopeKind","scopeKey","chapterId","slideDefinitionId","actorKind","actorRef","operationRef","beforeRevision","afterRevision","beforeSnapshot","afterSnapshot","beforeHash","afterHash","changedGroups") VALUES (
    ${randomUUID()},1,${central ? 'CENTRAL' : 'CHAPTER'},${scopeKey},${input.chapterId ?? null},${input.slideDefinitionId ?? null},'USER',${input.actorRef},${randomUUID()},${input.beforeRevision},${input.afterRevision},${input.beforeSnapshot}::jsonb,${input.afterSnapshot}::jsonb,${beforeHash},${afterHash},${input.changedGroups}::text[])`;
}

export async function saveCentralStats(input: UpdateCentralStatsInput, actorRef: string) {
  const parsed = updateCentralStatsSchema.safeParse(input);
  if (!parsed.success) throw new StatsConfigError('STATS_CONFIG_INVALID', 422);
  input = parsed.data;
  try {
    return await prisma.$transaction(async tx => {
      // Revalidate the live trusted actor inside the save transaction.
      const actor = await tx.user.findUnique({ where: { id: actorRef }, select: { role: true, status: true, activationPending: true } });
      if (!actor || actor.role !== 'SUPER_ADMIN' || actor.status !== 'ACTIVE' || actor.activationPending) throw new StatsConfigError('FORBIDDEN', 403);
      const rows = await tx.$queryRaw<Array<{ centralStatsVersion: number | null }>>`SELECT "centralStatsVersion" FROM "PlatformSettings" WHERE "id" = 'singleton' FOR UPDATE`;
      // The lock may have waited while the actor's trusted permissions changed.
      const lockedActor = await tx.user.findUnique({ where: { id: actorRef }, select: { role: true, status: true, activationPending: true } });
      if (!lockedActor || lockedActor.role !== 'SUPER_ADMIN' || lockedActor.status !== 'ACTIVE' || lockedActor.activationPending) throw new StatsConfigError('FORBIDDEN', 403);
      const current = rows[0]?.centralStatsVersion ?? 0;
      const next = assertStatsRevision(input.expectedRevision, current);
      const before = await readStatsSnapshot(tx, 'singleton', true);
      hashStatsSnapshot(before);
      const values = { ...(input.globalStats !== undefined ? { centralGlobalStats: input.globalStats } : {}), ...(input.indiaStats !== undefined ? { centralIndiaStats: input.indiaStats } : {}), centralStatsVersion: next, updatedBy: actorRef };
      const saved = rows.length
        ? await tx.platformSettings.update({ where: { id: 'singleton' }, data: values })
        : await tx.platformSettings.create({ data: { id: 'singleton', ...values } });
      const after = await readStatsSnapshot(tx, 'singleton', true);
      await writeStatsChangeHistory(tx, { actorRef, beforeRevision: current, afterRevision: next, beforeSnapshot: before, afterSnapshot: after,
        changedGroups: [...(input.globalStats !== undefined ? ['GLOBAL'] : []), ...(input.indiaStats !== undefined ? ['INDIA'] : [])] });
      return { globalStats: saved.centralGlobalStats, indiaStats: saved.centralIndiaStats, revision: next, available: true };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new StatsConfigError('STATS_VERSION_CONFLICT', 409);
    throw error;
  }
}

function validateChapterGroup(config: unknown): Record<string, unknown> {
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw new StatsConfigError('STATS_CONFIG_INVALID', 422);
  const value = config as Record<string, unknown>;
  const normalized = { ...value };
  if (value.hasOverride !== undefined && typeof value.hasOverride !== 'boolean') throw new StatsConfigError('STATS_CONFIG_INVALID', 422);
  if (value.title !== undefined) {
    const title = statsTitleSchema.safeParse(value.title);
    if (!title.success) throw new StatsConfigError('STATS_CONFIG_INVALID', 422);
    normalized.title = title.data;
  }
  // Switching to Central is explicit; dormant rows must be cleared by the caller.
  if (value.hasOverride === false) {
    if (value.stats !== undefined && value.stats !== null && (!Array.isArray(value.stats) || value.stats.length !== 0)) throw new StatsConfigError('STATS_CONFIG_INVALID', 422);
  } else {
    const stats = statsGroupSchema.safeParse(value.stats);
    if (!stats.success) throw new StatsConfigError('STATS_CONFIG_INVALID', 422);
    normalized.stats = stats.data;
  }
  return normalized;
}

export async function updateChapterStats(tx: Tx, args: {
  id: string; chapterId: string; expectedRevision: unknown; actorRef: string;
  data: Prisma.SlideDefinitionUpdateInput; where: Prisma.SlideDefinitionWhereUniqueInput;
  reauthorize: () => Promise<boolean>;
}) {
  // Match layout writers: Chapter first, then SlideDefinition, then history FKs.
  await tx.$queryRaw`SELECT "id" FROM "Chapter" WHERE "id" = ${args.chapterId} FOR NO KEY UPDATE`;
  const [current] = await tx.$queryRaw<Array<{ statsConfigVersion: number | null; slideKey: string }>>`SELECT "statsConfigVersion","slideKey" FROM "SlideDefinition" WHERE "id" = ${args.id} AND "chapterId" = ${args.chapterId} FOR UPDATE`;
  if (!current) throw new StatsConfigError('STATS_VERSION_CONFLICT', 409);
  if (!await args.reauthorize()) throw new StatsConfigError('FORBIDDEN', 403);
  if (args.data.config === undefined || !isStatsSlideKey(current.slideKey)) return tx.slideDefinition.update({ where: args.where, data: args.data });
  const before = await readStatsSnapshot(tx, args.id, false);
  const json = JSON.stringify(args.data.config);
  const [projection] = await tx.$queryRaw<Array<{ snapshot: string }>>`SELECT release1_stats_canonical(release1_stats_projection(${json}::jsonb,false)) AS snapshot`;
  if (before === projection.snapshot) return tx.slideDefinition.update({ where: args.where, data: args.data });
  const revision = current.statsConfigVersion ?? 0;
  const next = assertStatsRevision(args.expectedRevision, revision);
  const config = validateChapterGroup(args.data.config) as Prisma.InputJsonObject;
  hashStatsSnapshot(before);
  const saved = await tx.slideDefinition.update({ where: args.where, data: { ...args.data, config, statsConfigVersion: next } });
  await writeStatsChangeHistory(tx, { chapterId: args.chapterId, slideDefinitionId: args.id, actorRef: args.actorRef,
    beforeRevision: revision, afterRevision: next, beforeSnapshot: before, afterSnapshot: await readStatsSnapshot(tx,args.id,false), changedGroups: ['CHAPTER_STATS'] });
  return saved;
}

/** Archive metadata is protected even when the stats projection is unchanged. */
export async function updateChapterStatsArchive(tx: Tx, args: {
  ids: string[]; chapterId: string; actorRef: string; expectedRevision?: unknown; expectedSlideId?: string;
  data: { isArchived: boolean; archiveBatchId: string | null; archivedAt: Date | null; updatedBy: string };
  reauthorize: () => Promise<boolean>;
}) {
  await tx.$queryRaw`SELECT "id" FROM "Chapter" WHERE "id" = ${args.chapterId} FOR NO KEY UPDATE`;
  const slides = await tx.$queryRaw<Array<{ id: string; statsConfigVersion: number | null; stats: boolean }>>`
    SELECT "id", "statsConfigVersion", public.release1_is_stats_definition("slideKey", "copyOfSlideId") AS stats
    FROM "SlideDefinition" WHERE "chapterId" = ${args.chapterId} AND "id" IN (${Prisma.join(args.ids)}) ORDER BY "id" FOR UPDATE`;
  if (slides.length !== args.ids.length) throw new StatsConfigError('STATS_VERSION_CONFLICT', 409);
  if (!await args.reauthorize()) throw new StatsConfigError('FORBIDDEN', 403);
  for (const slide of slides) {
    if (!slide.stats) continue;
    const revision = slide.statsConfigVersion ?? 0;
    const expected = args.expectedSlideId === slide.id ? args.expectedRevision : undefined;
    const next = assertStatsRevision(expected === undefined ? revision : expected, revision);
    const before = await readStatsSnapshot(tx, slide.id, false);
    hashStatsSnapshot(before);
    await tx.slideDefinition.update({ where: { id: slide.id, chapterId: args.chapterId }, data: { ...args.data, statsConfigVersion: next } });
    await writeStatsChangeHistory(tx, { chapterId: args.chapterId, slideDefinitionId: slide.id, actorRef: args.actorRef,
      beforeRevision: revision, afterRevision: next, beforeSnapshot: before, afterSnapshot: await readStatsSnapshot(tx, slide.id, false), changedGroups: ['CHAPTER_STATS'] });
  }
  const otherIds = slides.filter(slide => !slide.stats).map(slide => slide.id);
  if (otherIds.length) await tx.slideDefinition.updateMany({
    where: { chapterId: args.chapterId, id: { in: otherIds }, isArchived: !args.data.isArchived }, data: args.data,
  });
}

export async function initialChapterStats<T extends { id: string; chapterId: string }>(tx: Tx, args: { slideKey: string; config: unknown; expectedRevision: unknown; actorRef: string; create: (revision: number) => Promise<T> }) {
  const config = args.config as Record<string, unknown> | null;
  const hasStats = isStatsSlideKey(args.slideKey) && (!config || typeof config !== 'object' || Array.isArray(config) || ['stats','hasOverride','title'].some(k => Object.hasOwn(config,k)));
  if (!hasStats) return args.create(0);
  assertStatsRevision(args.expectedRevision,0);
  // The existing create callback closes over this config object; normalize it
  // before creation so the first persisted projection and history are identical.
  Object.assign(config!, validateChapterGroup(config));
  const before = await missingSnapshot(tx,false);
  const saved = await args.create(1);
  await writeStatsChangeHistory(tx, { chapterId: saved.chapterId, slideDefinitionId: saved.id, actorRef: args.actorRef,
    beforeRevision: 0, afterRevision: 1, beforeSnapshot: before, afterSnapshot: await readStatsSnapshot(tx,saved.id,false), changedGroups:['CHAPTER_STATS'] });
  return saved;
}
