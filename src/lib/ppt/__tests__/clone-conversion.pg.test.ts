// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Prisma, PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyConversionReport, createConversionReport, rollbackConversion, loadConversionState } from '../../../../scripts/ppt/clone-conversion-store';
import { canonicalHash } from '../../../../scripts/ppt/clone-conversion-core.mjs';
import { databaseIdentity, main, readMeetingCatalog } from '../../../../scripts/ppt/convert-clones-to-linked';

const url = process.env.PPT_LIVE_GUARD_TEST_DATABASE_URL;
const db = new PrismaClient({ datasources: { db: { url } } });
const chapters: string[] = [];
const identity = 'synthetic-local-fixture-identity';
let directory: string;
const catalog = [
  { id: 'slide_04_president_announcement_1', template: 'single_person', recurring_group: 'president', section: 'Opening', fields: [{ key: 'title', default: 'President Announcement' }] },
  { id: 'slide_10_president_announcement_2', template: 'single_person', recurring_group: 'president', section: 'Close', fields: [{ key: 'title', default: 'President Announcement' }] },
  { id: 'slide_16_president_announcement_3', template: 'single_person', recurring_group: 'president', section: 'Close', fields: [{ key: 'title', default: 'President Announcement' }] },
];
async function fixture() {
  const chapter = await db.chapter.create({ data: { name: 'Synthetic Conversion Chapter', slug: `l3-conversion-${randomUUID()}` } }); chapters.push(chapter.id);
  const role = await db.roleDefinition.create({ data: { chapterId: chapter.id, name: 'President', slug: 'president' } });
  const member = await db.member.create({ data: { chapterId: chapter.id, firstName: 'Synthetic', lastName: 'President', email: `conversion-${randomUUID()}@fixture.invalid`, company: 'Fixture', category: 'Fixture', joinDate: new Date() } });
  await db.chapterDesignation.create({ data: { chapterId: chapter.id, roleDefinitionId: role.id, memberId: member.id } });
  const slides = [];
  for (const [index, def] of catalog.entries()) {
    const slide = await db.slideDefinition.create({ data: { chapterId: chapter.id, slideKey: def.id, label: 'President Announcement', section: def.section, templateKey: def.template, slideType: 'DESIGNATION', displayOrder: index + 1, config: index === 2 ? { title: 'Different Fixture' } : {} } }); slides.push(slide);
    await db.roleSlideMapping.create({ data: { chapterId: chapter.id, roleDefinitionId: role.id, slideId: slide.slideKey, templateKey: 'single_person', displayOrder: index } });
  }
  return { chapter, role, slides, member };
}

describe.sequential('conversion real DB backup, drift and exact inverse', () => {
  beforeAll(async () => {
    if (!url) throw Error('Critical conversion tests require PPT_LIVE_GUARD_TEST_DATABASE_URL; never silently skip.');
    const target = new URL(url);
    if (!['postgres:', 'postgresql:'].includes(target.protocol) || target.hostname !== '127.0.0.1' || target.pathname !== '/attempt_fixture' || process.env.DATABASE_URL !== url) throw Error('Critical conversion tests require exact controller loopback fixture.');
    await mkdir(path.resolve('.scratch/l3-review-fix'), { recursive: true });
    directory = await mkdtemp(path.resolve('.scratch/l3-review-fix/conversion-fixture-'));
  });
  afterAll(async () => { for (const chapterId of chapters) { await db.slideDefinition.deleteMany({ where: { chapterId, copyOfSlideId: { not: null } } }); await db.chapter.delete({ where: { id: chapterId } }); } await db.$disconnect(); });
  it('report is read-only; identical converts, differing is unchanged; repeat no-op and rollback/reapply restore hashes', async () => {
    const f = await fixture(); const before = await loadConversionState(db, f.chapter.id); const beforeHash = canonicalHash(before);
    const report = await createConversionReport(db, f.chapter.slug, catalog, identity);
    expect(canonicalHash(await loadConversionState(db, f.chapter.id))).toBe(beforeHash);
    const backupFile = path.join(directory, 'roundtrip-backup.json');
    const apply = await applyConversionReport(db, report, catalog, identity, backupFile);
    expect(apply.converted).toBe(1);
    const backup = JSON.parse(await readFile(backupFile, 'utf8'));
    expect(backup.before.rows[0]).toEqual(JSON.parse(JSON.stringify(f.slides[1])));
    expect(backup.before.mappings).toHaveLength(1);
    expect((await db.slideDefinition.findUniqueOrThrow({ where: { id: f.slides[1].id } })).copyOfSlideId).toBe(f.slides[0].id);
    expect(await db.slideDefinition.findUniqueOrThrow({ where: { id: f.slides[2].id } })).toEqual(f.slides[2]);
    expect(await db.roleSlideMapping.count({ where: { chapterId: f.chapter.id, roleDefinitionId: f.role.id } })).toBe(2);
    const repeat = await applyConversionReport(db, report, catalog, identity, path.join(directory, 'no-op.json'));
    expect(repeat.converted).toBe(0); expect(repeat.noop).toBe(true);
    await rollbackConversion(db, backupFile, f.chapter.slug, identity);
    expect(canonicalHash(await loadConversionState(db, f.chapter.id))).toBe(beforeHash);
    const reapplied = await applyConversionReport(db, report, catalog, identity, path.join(directory, 'reapply.json'));
    expect(reapplied.converted).toBe(1);
    const receipt = { chapter: f.chapter.slug, beforeHash, afterHash: canonicalHash(await loadConversionState(db, f.chapter.id)), reportHash: report.reportHash, apply, repeat, rollbackHash: beforeHash, reapplied };
    await writeFile(path.join(directory, 'roundtrip-receipt.json'), JSON.stringify(receipt, null, 2));
  });
  it('nested legacy family uses the first saved-deck row as a flat root and respects include-groups', async () => {
    const f = await fixture(); const rows = [];
    for (const [index, slideKey] of ['custom', 'custom__clone_17', 'custom__clone_17__clone_18'].entries()) {
      rows.push(await db.slideDefinition.create({ data: { chapterId: f.chapter.id, slideKey, label: index ? 'Exact (Copy)' : 'Exact', section: 'Custom', templateKey: 'title_only', slideType: 'STATIC', isCustom: true, displayOrder: 20 + index, config: { title: 'Exact' } } }));
    }
    await db.pptSequence.create({ data: { chapterId: f.chapter.id, name: 'Synthetic Order', isDefault: true, orderedSlideDefinitionIds: [rows[1].id, rows[0].id, rows[2].id] } });
    const beforeHash = canonicalHash(await loadConversionState(db, f.chapter.id));
    const report = await createConversionReport(db, f.chapter.slug, catalog, identity, { includeGroups: ['legacy-clones'] });
    const candidates = report.plan.candidates.filter(row => row.status === 'identical');
    expect(candidates.map(row => [row.copyId, row.rootId])).toEqual([[rows[0].id, rows[1].id], [rows[2].id, rows[1].id]]);
    const backupFile = path.join(directory, 'legacy-family-backup.json');
    expect((await applyConversionReport(db, report, catalog, identity, backupFile)).converted).toBe(2);
    expect((await db.slideDefinition.findUniqueOrThrow({ where: { id: f.slides[1].id } })).copyOfSlideId).toBeNull();
    expect((await applyConversionReport(db, report, catalog, identity, path.join(directory, 'legacy-noop.json'))).noop).toBe(true);
    await rollbackConversion(db, backupFile, f.chapter.slug, identity);
    expect(canonicalHash(await loadConversionState(db, f.chapter.id))).toBe(beforeHash);
  });
  it('backup write failure prevents all mutations', async () => {
    const f = await fixture(); const report = await createConversionReport(db, f.chapter.slug, catalog, identity); const beforeHash = canonicalHash(await loadConversionState(db, f.chapter.id));
    await expect(applyConversionReport(db, report, catalog, identity, path.join(directory, 'missing-parent', 'backup.json'))).rejects.toThrow();
    expect(canonicalHash(await loadConversionState(db, f.chapter.id))).toBe(beforeHash);
  });
  it.each([
    ['--include-groups', 'welcome-visitors'],
    ['--original', 'president=slide_04_president_announcement_1'],
    ['--output', 'ignored.json'],
  ])('CLI apply rejects report-generation flag %s before any DB mutation or backup', async (flag, value) => {
    const f = await fixture(); const actualCatalog = readMeetingCatalog();
    const report = await createConversionReport(db, f.chapter.slug, actualCatalog, databaseIdentity(url!));
    expect(report.plan.candidates.some(row => row.status === 'identical')).toBe(true);
    const beforeHash = canonicalHash(await loadConversionState(db, f.chapter.id));
    const reportFile = path.join(directory, `${flag.slice(2)}-report.json`);
    const backupFile = path.join(directory, `${flag.slice(2)}-rejected-backup.json`);
    await writeFile(reportFile, JSON.stringify(report));
    await expect(main(['--chapter', f.chapter.slug, '--apply', '--report-file', reportFile, '--backup', backupFile, flag, value])).rejects.toThrow(/report-generation.*apply|apply.*report-generation/i);
    expect(canonicalHash(await loadConversionState(db, f.chapter.id))).toBe(beforeHash);
    await expect(readFile(backupFile)).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('SQL NULL and JSON null snapshots both restore exactly with a repeat Apply no-op', async () => {
    const f = await fixture();
    await db.slideDefinition.update({ where: { id: f.slides[1].id }, data: { appliedLayoutSnapshot: Prisma.JsonNull } });
    const before = await loadConversionState(db, f.chapter.id);
    expect(before.nullableJsonNullIds).toContain(f.slides[1].id);
    const report = await createConversionReport(db, f.chapter.slug, catalog, identity);
    const backupFile = path.join(directory, 'json-null-backup.json');
    expect((await applyConversionReport(db, report, catalog, identity, backupFile)).converted).toBe(1);
    expect((await applyConversionReport(db, report, catalog, identity, path.join(directory, 'null-repeat.json'))).noop).toBe(true);
    await rollbackConversion(db, backupFile, f.chapter.slug, identity);
    expect(canonicalHash(await loadConversionState(db, f.chapter.id))).toBe(canonicalHash(before));
  });
  it('backup validation checks role/root scope as well as its integrity hash', async () => {
    const f = await fixture(); const report = await createConversionReport(db, f.chapter.slug, catalog, identity);
    const backupFile = path.join(directory, 'scope-backup.json'); await applyConversionReport(db, report, catalog, identity, backupFile);
    const original = JSON.parse(await readFile(backupFile, 'utf8'));
    const beforeHash = canonicalHash(await loadConversionState(db, f.chapter.id));
    for (const field of ['roles', 'roots']) {
      const changed = structuredClone(original); changed[field][0].chapterId = 'foreign-chapter';
      const unsigned = structuredClone(changed); delete unsigned.backupHash; changed.backupHash = canonicalHash(unsigned);
      const filename = path.join(directory, `invalid-${field}-backup.json`); await writeFile(filename, JSON.stringify(changed));
      await expect(rollbackConversion(db, filename, f.chapter.slug, identity)).rejects.toThrow(/scope/i);
      expect(canonicalHash(await loadConversionState(db, f.chapter.id))).toBe(beforeHash);
    }
  });
  it('report drift or foreign identity aborts; rollback refuses newer row or mapping state', async () => {
    const f = await fixture(); const report = await createConversionReport(db, f.chapter.slug, catalog, identity);
    await expect(applyConversionReport(db, report, catalog, 'different-db', path.join(directory, 'foreign.json'))).rejects.toThrow(/identity|scope/i);
    await db.slideDefinition.update({ where: { id: f.slides[1].id }, data: { label: 'Newer Label' } });
    const changedHash = canonicalHash(await loadConversionState(db, f.chapter.id));
    await expect(applyConversionReport(db, report, catalog, identity, path.join(directory, 'drift.json'))).rejects.toThrow(/drift|changed/i);
    expect(canonicalHash(await loadConversionState(db, f.chapter.id))).toBe(changedHash);
    const fresh = await createConversionReport(db, f.chapter.slug, catalog, identity);
    const backupFile = path.join(directory, 'newer-state-backup.json'); await applyConversionReport(db, fresh, catalog, identity, backupFile);
    await db.slideDefinition.update({ where: { id: f.slides[1].id }, data: { isEnabled: false } });
    const newerHash = canonicalHash(await loadConversionState(db, f.chapter.id));
    await expect(rollbackConversion(db, backupFile, f.chapter.slug, identity)).rejects.toThrow(/newer|changed|drift/i);
    expect(canonicalHash(await loadConversionState(db, f.chapter.id))).toBe(newerHash);
  });
});
