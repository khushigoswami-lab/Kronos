import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { prisma as db } from '@/lib/prisma';
import { hashStatsSnapshot, saveCentralStats, updateChapterStats } from '../stats-change-history';

const url = process.env.K61_DB_URL;
const rows = (value: string) => [{ value, label:'K61 fixture', icon:'chapters' as const }];
const count = () => db.statsChangeHistory.count();
const central = () => db.platformSettings.findUniqueOrThrow({ where:{ id:'singleton' } });
describe.skipIf(!url)('K61 isolated database concurrency/history/protection', () => {
  beforeAll(async () => {
    const parsed = new URL(url!);
    if (parsed.hostname !== '127.0.0.1' || !parsed.pathname.startsWith('/k61_')) throw new Error('K61 owned local fixture URL required');
    for (const id of ['k61-super','x'.repeat(129)]) await db.user.create({ data: { id, email:[id,'k61.invalid'].join('@'), passwordHash:'synthetic-disabled', firstName:'Fixture', lastName:'Operator', role:'SUPER_ADMIN' } });
    await db.chapter.create({ data:{ id:'k61-db-chapter', name:'K61 DB fixture',slug:'k61-db-fixture' } });
    await db.slideDefinition.create({ data:{ id:'k61-db-slide',chapterId:'k61-db-chapter',slideKey:'slide_28_global_stats',label:'Stats',slideType:'DATA_DRIVEN',section:'Stats',templateKey:'stats',config:{} } });
  });
  afterAll(() => db.$disconnect());
  it('missing-singleton creation race has exactly one committed revision/history', async () => {
    const result = await Promise.allSettled(['A','B'].map(value => saveCentralStats({ expectedRevision:0,globalStats:rows(value) },'k61-super')));
    expect(result.filter(r=>r.status==='fulfilled')).toHaveLength(1);
    expect(result.filter(r=>r.status==='rejected')).toHaveLength(1);
    expect((result.find(r=>r.status==='rejected') as PromiseRejectedResult).reason).toMatchObject({ code:'STATS_VERSION_CONFLICT',status:409 });
    expect((await central()).centralStatsVersion).toBe(1);
    expect(await count()).toBe(1);
  });
  it('two existing-singleton saves from one version yield one winner and one 409', async () => {
    const revision = (await central()).centralStatsVersion!;
    const before = await count();
    const result = await Promise.allSettled(['C','D'].map(value => saveCentralStats({ expectedRevision:revision,indiaStats:rows(value) },'k61-super')));
    expect(result.filter(r=>r.status==='fulfilled')).toHaveLength(1);
    expect((result.find(r=>r.status==='rejected') as PromiseRejectedResult).reason).toMatchObject({ code:'STATS_VERSION_CONFLICT' });
    expect((await central()).centralStatsVersion).toBe(revision+1);
    expect(await count()).toBe(before+1);
  });
  it('a history INSERT constraint failure rolls back values and revision', async () => {
    const before = await central(), histories = await count();
    await expect(saveCentralStats({ expectedRevision:before.centralStatsVersion!,globalStats:rows('rollback') },'x'.repeat(129))).rejects.toThrow();
    expect(await central()).toEqual(before);
    expect(await count()).toBe(histories);
  });
  it('root_cas_history full-config stats saves racing from one revision cannot overwrite each other', async () => {
    const before = await count();
    const result = await Promise.allSettled(['E','F'].map(value => db.$transaction(tx=>updateChapterStats(tx,{
      id:'k61-db-slide',chapterId:'k61-db-chapter',expectedRevision:0,actorRef:'k61-super',
      where:{id:'k61-db-slide'},data:{config:{hasOverride:true,title:'Exact title',stats:rows(value)}},reauthorize:async()=>true,
    }))));
    expect(result.filter(r=>r.status==='fulfilled')).toHaveLength(1);
    expect((result.find(r=>r.status==='rejected') as PromiseRejectedResult).reason).toMatchObject({ code:'STATS_VERSION_CONFLICT' });
    expect(await count()).toBe(before+1);
  });
  it('rejects an old writer, and rejects a revision-only writer without matching history', async () => {
    const before = await db.slideDefinition.findUniqueOrThrow({where:{id:'k61-db-slide'}}), histories = await count();
    await expect(db.slideDefinition.update({where:{id:before.id},data:{config:{stats:rows('old writer')}}})).rejects.toThrow();
    await expect(db.slideDefinition.update({where:{id:before.id},data:{config:{stats:rows('no history')},statsConfigVersion:2}})).rejects.toThrow();
    expect(await db.slideDefinition.findUniqueOrThrow({where:{id:before.id}})).toEqual(before);
    expect(await count()).toBe(histories);
  });
  it('allows unrelated config/settings updates without changing the stats projection/history', async () => {
    const before = await count();
    await db.$executeRaw`UPDATE "SlideDefinition" SET "config" = "config" || '{"showTimer":true}'::jsonb WHERE "id" = 'k61-db-slide'`;
    await db.platformSettings.update({where:{id:'singleton'},data:{tenureMonths:7}});
    expect(await count()).toBe(before);
  });
  it('root_cas_history excludes card-only changes and preserves the protected revision', async () => {
    const before = await count();
    const original = await db.slideDefinition.findUniqueOrThrow({ where: { id: 'k61-db-slide' } });
    await db.$executeRaw`UPDATE "SlideDefinition" SET "config" = "config" || '{"_cards":[{"stats":"saved card values"}]}'::jsonb WHERE "id" = 'k61-db-slide'`;
    expect(await count()).toBe(before);
    expect((await db.slideDefinition.findUniqueOrThrow({ where: { id: 'k61-db-slide' } })).statsConfigVersion).toBe(original.statsConfigVersion);
  });
  it('preserves arbitrary-precision malformed numeric snapshot values and canonical scalar ordering', async () => {
    const [value] = await db.$queryRaw<Array<{ canonical:string; hash:string }>>`SELECT release1_stats_canonical('{"stats":[{"value":123456789012345678901234567890.1000,"label":"Exact"}],"hasOverride":null}'::jsonb) AS canonical,
      encode(sha256(convert_to(release1_stats_canonical('{"stats":[{"value":123456789012345678901234567890.1000,"label":"Exact"}],"hasOverride":null}'::jsonb),'UTF8')),'hex') AS hash`;
    expect(value.canonical).toContain('123456789012345678901234567890.1');
    expect(hashStatsSnapshot(value.canonical)).toBe(value.hash);
  });
  it('retains referenced chapters/slides through RESTRICT', async () => {
    await expect(db.slideDefinition.delete({where:{id:'k61-db-slide'}})).rejects.toMatchObject({code:'P2003'});
    await expect(db.chapter.delete({where:{id:'k61-db-chapter'}})).rejects.toMatchObject({code:'P2003'});
  });
  it('refuses UPDATE DELETE TRUNCATE and disabling triggers under a nonowner runtime role', async () => {
    await db.$executeRawUnsafe('CREATE ROLE k61_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT');
    await db.$executeRawUnsafe('GRANT USAGE ON SCHEMA public TO k61_runtime');
    await db.$executeRawUnsafe('GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE ON "StatsChangeHistory" TO k61_runtime');
    for (const command of ['UPDATE "StatsChangeHistory" SET "actorRef"=\'changed\'','DELETE FROM "StatsChangeHistory"','TRUNCATE "StatsChangeHistory"','ALTER TABLE "StatsChangeHistory" DISABLE TRIGGER USER']) {
      await expect(db.$transaction(async tx => { await tx.$executeRawUnsafe('SET LOCAL ROLE k61_runtime'); await tx.$executeRawUnsafe(command); })).rejects.toThrow();
    }
  });
  it('honestly demonstrates owner/superuser bypass in an isolated rolled-back transaction', async () => {
    const before = await count();
    await expect(db.$transaction(async tx => {
      await tx.$executeRawUnsafe('ALTER TABLE "StatsChangeHistory" DISABLE TRIGGER USER');
      expect(await tx.$executeRawUnsafe('UPDATE "StatsChangeHistory" SET "actorRef"=\'owner-bypass\'')).toBeGreaterThan(0);
      throw new Error('ROLLBACK_ONLY_OWNER_BYPASS_DEMONSTRATED');
    })).rejects.toThrow('ROLLBACK_ONLY_OWNER_BYPASS_DEMONSTRATED');
    expect(await count()).toBe(before);
  });
});
