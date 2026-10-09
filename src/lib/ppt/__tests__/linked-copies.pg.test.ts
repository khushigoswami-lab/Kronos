// @vitest-environment node
/** Critical routes run only on the controller-owned loopback disposable fixture. */
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ db: null as PrismaClient | null, assetDelete: vi.fn(), session: null as { user: { id: string; role: string; chapterId: string | null; memberId?: string | null; planKeys: string[] } } | null }));
vi.mock('@/lib/prisma', async () => { const { PrismaClient } = await import('@prisma/client'); state.db = new PrismaClient({ datasources: { db: { url: process.env.PPT_LIVE_GUARD_TEST_DATABASE_URL } } }); return { prisma: state.db }; });
vi.mock('@/lib/auth', () => ({ auth: async () => state.session }));
vi.mock('@/lib/slide-content-assets', async importOriginal => ({ ...(await importOriginal<typeof import('@/lib/slide-content-assets')>()), deleteAssetFiles: async (paths: string[]) => { state.assetDelete(paths); return { deleted: paths, failed: [] }; } }));
vi.mock('@/lib/ppt/build-chapter-generated-slides', async importOriginal => ({ ...(await importOriginal<typeof import('@/lib/ppt/build-chapter-generated-slides')>()), buildChapterGeneratedSlides: async () => ({ slides: { slide_04_president_announcement_1: { title: 'Generated Original', name: 'Synthetic Person' } }, warnings: [] }) }));
vi.mock('@/lib/ppt/rules-based-counts', () => ({ loadRulesBasedCounts: async () => ({}) }));
vi.mock('@/lib/ppt/seating-members', () => ({ loadMemberCardRosterPreflight: async () => ({ plannedCount: 1 }) }));
import { POST as reuse } from '@/app/api/chapters/[chapterId]/slide-definitions/[slideId]/clone/route';
import { GET as readOne, PUT as edit, DELETE as remove } from '@/app/api/chapters/[chapterId]/slide-definitions/[slideId]/route';
import { GET as readList } from '@/app/api/chapters/[chapterId]/slide-definitions/route';
import { validateOperations, previewRoleSlideLinks, applyRoleSlideLinks, undoRoleSlideLinks } from '../role-slide-mapping-service';
import { GET as preview, POST as draftPreview } from '@/app/api/ppt/preview-slide/[slideKey]/route';
import { GET as health } from '@/app/api/ppt/slide-health/route';
import { POST as applyLayout } from '@/app/api/chapters/[chapterId]/slide-definitions/target-layout/route';
import { defaultLayoutDocument } from '../layout-defaults';

const db = () => state.db!;
const request = (method: string, body?: unknown) => new NextRequest('http://fixture.invalid/copies', { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
const params = (chapterId: string, slideId: string) => ({ params: Promise.resolve({ chapterId, slideId }) });
const chapters: string[] = [];
async function fixture() {
  const chapter = await db().chapter.create({ data: { name: 'Synthetic Copy Chapter', slug: `l3-copy-${randomUUID()}` } }); chapters.push(chapter.id);
  const pptModule = await db().module.upsert({ where: { key: 'ppt' }, update: {}, create: { key: 'ppt', name: 'PPT' } });
  await db().chapterModuleSubscription.create({ data: { chapterId: chapter.id, moduleId: pptModule.id, currentPeriodStart: new Date(Date.now() - 86400000), currentPeriodEnd: new Date(Date.now() + 86400000) } });
  const user = await db().user.create({ data: { chapterId: chapter.id, firstName: 'Synthetic', lastName: 'Operator', email: `l3-${randomUUID()}@fixture.invalid`, passwordHash: 'unused-fixture', role: 'CHAPTER_ADMIN', status: 'ACTIVE' } });
  state.session = { user: { id: user.id, role: user.role, chapterId: chapter.id, planKeys: [] } };
  const role = await db().roleDefinition.create({ data: { chapterId: chapter.id, name: 'President', slug: 'president' } });
  const member = await db().member.create({ data: { chapterId: chapter.id, firstName: 'Synthetic', lastName: 'Person', email: `l3-member-${randomUUID()}@fixture.invalid`, company: 'Fixture', category: 'Fixture', joinDate: new Date() } });
  await db().chapterDesignation.create({ data: { chapterId: chapter.id, roleDefinitionId: role.id, memberId: member.id } });
  const root = await db().slideDefinition.create({ data: { chapterId: chapter.id, slideKey: 'slide_04_president_announcement_1', label: 'President Announcement', section: 'Opening', slideType: 'DESIGNATION', templateKey: 'single_person', displayOrder: 1, isCustom: true, config: { title: 'Synthetic Announcement', attachments: ['synthetic.pptx'] } } });
  const later = await db().slideDefinition.create({ data: { chapterId: chapter.id, slideKey: 'later', label: 'Later', section: 'Close', slideType: 'STATIC', templateKey: 'title_only', displayOrder: 2 } });
  await db().roleSlideMapping.create({ data: { chapterId: chapter.id, roleDefinitionId: role.id, slideId: root.slideKey, templateKey: 'single_person' } });
  return { chapterId: chapter.id, root, later, role, user };
}

describe.sequential('linked copy real DB transactions and live authorization', () => {
  beforeAll(() => {
    const value = process.env.PPT_LIVE_GUARD_TEST_DATABASE_URL;
    if (!value) throw Error('Critical copy DB tests require PPT_LIVE_GUARD_TEST_DATABASE_URL; never silently skip.');
    const url = new URL(value);
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.hostname !== '127.0.0.1' || url.pathname !== '/attempt_fixture' || process.env.DATABASE_URL !== value) throw Error('Controller-owned loopback fixture required.');
  });
  afterAll(async () => {
    // Only synthetic ids created by this suite. Restrict self-links require copies first.
    for (const chapterId of chapters) {
      await db().slideDefinition.deleteMany({ where: { chapterId, copyOfSlideId: { not: null } } });
      await db().roleSlideLinkBatch.deleteMany({ where: { chapterId } });
      await db().user.deleteMany({ where: { chapterId } });
      await db().chapter.delete({ where: { id: chapterId } });
    }
    await db().$disconnect();
  });
  it('Use Again links root, shifts atomically, keeps empty payload and no mapping', async () => {
    const f = await fixture();
    const response = await reuse(request('POST'), params(f.chapterId, f.root.id));
    expect(response.status).toBe(201);
    const copy = (await response.json()).data;
    expect(copy).toMatchObject({ copyOfSlideId: f.root.id, config: {}, masterLayoutId: null, appliedLayoutSnapshot: null, displayOrder: 2 });
    expect(copy.slideKey).toMatch(/^slide_copy_[a-f0-9]{12}$/);
    expect(await db().roleSlideMapping.count({ where: { chapterId: f.chapterId, slideId: copy.slideKey } })).toBe(0);
    expect((await db().slideDefinition.findUniqueOrThrow({ where: { id: f.later.id } })).displayOrder).toBe(3);
    const nested = await reuse(request('POST'), params(f.chapterId, copy.id));
    expect((await nested.json()).data.copyOfSlideId).toBe(f.root.id);
  });
  it('failed creation rolls back the real order shift', async () => {
    const f = await fixture();
    const before = await db().slideDefinition.findMany({ where: { chapterId: f.chapterId }, orderBy: { id: 'asc' } });
    // A scoped DB CHECK forces INSERT failure after updateMany. No mock transaction.
    const name = `l3_copy_failure_${randomUUID().replaceAll('-', '')}`;
    await db().$executeRawUnsafe(`ALTER TABLE "SlideDefinition" ADD CONSTRAINT "${name}" CHECK ("chapterId" <> '${f.chapterId}' OR "slideKey" NOT LIKE 'slide_copy_%')`);
    try { expect((await reuse(request('POST'), params(f.chapterId, f.root.id))).status).toBe(500); }
    finally { await db().$executeRawUnsafe(`ALTER TABLE "SlideDefinition" DROP CONSTRAINT "${name}"`); }
    expect(await db().slideDefinition.findMany({ where: { chapterId: f.chapterId }, orderBy: { id: 'asc' } })).toEqual(before);
  });
  it('copy content/layout edits return409; own switch and section return200; original deletion returns409 with no mutation', async () => {
    const f = await fixture(); const response = await reuse(request('POST'), params(f.chapterId, f.root.id)); const copy = (await response.json()).data;
    for (const body of [{ label: 'Changed' }, { config: {} }, { templateKey: 'title_only' }, { slideType: 'STATIC' }, { masterLayoutId: null }, { appliedLayoutSnapshot: {} }]) {
      const denied = await edit(request('PUT', body), params(f.chapterId, copy.id)); expect(denied.status).toBe(409); expect(await denied.json()).toMatchObject({ code: 'COPY_FOLLOWS_ORIGINAL', originalId: f.root.id });
    }
    expect((await edit(request('PUT', { isEnabled: false, section: 'Close' }), params(f.chapterId, copy.id))).status).toBe(200);
    const before = await db().slideDefinition.findMany({ where: { chapterId: f.chapterId }, orderBy: { id: 'asc' } });
    const denied = await remove(request('DELETE'), params(f.chapterId, f.root.id)); expect(denied.status).toBe(409); expect(await denied.json()).toMatchObject({ code: 'HAS_COPIES', copies: [{ id: copy.id }] });
    expect(await db().slideDefinition.findMany({ where: { chapterId: f.chapterId }, orderBy: { id: 'asc' } })).toEqual(before);
    expect((await remove(request('DELETE'), params(f.chapterId, copy.id))).status).toBe(200);
  });
  it('GET exposes disabled original and copies; picker excludes copies; mapping validation refuses them', async () => {
    const f = await fixture(); const copy = (await (await reuse(request('POST'), params(f.chapterId, f.root.id))).json()).data;
    await db().slideDefinition.update({ where: { id: f.root.id }, data: { isEnabled: false } });
    const one = await readOne(request('GET'), params(f.chapterId, copy.id)); expect((await one.json()).data.copyOf.id).toBe(f.root.id);
    await db().roleSlideMapping.updateMany({ where: { chapterId: f.chapterId, slideId: f.root.slideKey }, data: { templateKey: 'multi_person' } });
    const list = await readList(request('GET'), { params: Promise.resolve({ chapterId: f.chapterId }) }); expect((await list.json()).data.find((d: { id: string }) => d.id === copy.id).copyOf.id).toBe(f.root.id);
    const refreshed = await readList(request('GET'), { params: Promise.resolve({ chapterId: f.chapterId }) });
    expect((await refreshed.json()).data.find((d: { id: string }) => d.id === copy.id).effectiveTemplateKey).toBe('multi_person');
    const roles = await db().roleDefinition.findMany({ where: { chapterId: f.chapterId }, include: { slideMappings: true } });
    await expect(db().$transaction(tx => validateOperations(tx, f.chapterId, roles, [{ roleId: f.role.id, expectedMappingRevision: roles[0].mappingRevision, mode: 'replace-confirmed', mappings: [{ slideId: copy.slideKey, templateKey: 'single_person', displayOrder: 1, displayMode: 'COMPANY_INFO' }] }]))).rejects.toMatchObject({ status: 409, details: { code: 'COPY_CANNOT_BE_MAPPED' } });
    const preview = await previewRoleSlideLinks(f.chapterId, { chapterId: f.chapterId, userId: f.user.id, capabilities: ['roles.manage', 'ppt.edit'], permissionRevision: 'fixture' } as Parameters<typeof previewRoleSlideLinks>[1], { intent: 'manual' }, db());
    expect(JSON.stringify(preview.roles)).not.toContain(copy.slideKey);
  });
  it('archived, noncopyable, cyclic and cross-chapter sources are rejected; tenant and role boundaries remain live', async () => {
    const f = await fixture(); const foreign = await fixture(); state.session = { user: { id: f.user.id, role: 'CHAPTER_ADMIN', chapterId: f.chapterId, planKeys: [] } };
    expect((await reuse(request('POST'), params(foreign.chapterId, foreign.root.id))).status).toBe(403);
    const escaped = await db().slideDefinition.create({ data: { chapterId: f.chapterId, slideKey: 'escaped', label: 'Escape', slideType: 'STATIC', templateKey: 'title_only', section: 'Close', copyOfSlideId: foreign.root.id } });
    expect((await reuse(request('POST'), params(f.chapterId, escaped.id))).status).toBe(409);
    await db().slideDefinition.update({ where: { id: escaped.id }, data: { copyOfSlideId: escaped.id } });
    expect((await reuse(request('POST'), params(f.chapterId, escaped.id))).status).toBe(409);
    await db().slideDefinition.update({ where: { id: escaped.id }, data: { copyOfSlideId: null, slideKey: 'slide_46_weekly_presentation' } });
    expect((await reuse(request('POST'), params(f.chapterId, escaped.id))).status).toBe(409);
    await db().slideDefinition.update({ where: { id: f.root.id }, data: { isArchived: true } });
    expect((await reuse(request('POST'), params(f.chapterId, f.root.id))).status).toBe(409);
    await db().user.update({ where: { id: f.user.id }, data: { role: 'LT_MEMBER' } });
    expect((await reuse(request('POST'), params(f.chapterId, f.later.id))).status).toBe(403);
  });
  it('preview resolves original row/content and health does not require copies to have a mapping', async () => {
    const f = await fixture();
    const copy = await db().slideDefinition.create({ data: { chapterId: f.chapterId, slideKey: 'slide_10_president_announcement_2', label: 'Repeat', slideType: 'DESIGNATION', templateKey: 'single_person', section: 'Close', copyOfSlideId: f.root.id, config: {} } });
    const fetchMock = vi.fn().mockResolvedValue(new Response(new Uint8Array([137, 80, 78, 71]), { headers: { 'content-type': 'image/png' } }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const response = await preview(new NextRequest(`http://fixture.invalid/preview?chapterId=${f.chapterId}`), { params: Promise.resolve({ slideKey: copy.slideKey }) });
      expect(response.status).toBe(200); expect(response.headers.get('x-preview-of')).toBe(f.root.slideKey);
      const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(payload.slideKey).toBe(f.root.slideKey);
      expect(payload.data.title).toBe('Synthetic Announcement');
      const result = await health(new NextRequest(`http://fixture.invalid/health?chapterId=${f.chapterId}`));
      expect(result.status).toBe(200);
      const row = (await result.json()).rows.find((row: { slideId: string }) => row.slideId === copy.slideKey);
      expect(row.status).toBe('OK'); expect(row.issue).not.toBe('No role linked');
    } finally { vi.unstubAllGlobals(); }
  });
  it('copies cannot preview an independent draft; targeted layout Apply leaves copies untouched', async () => {
    const f = await fixture(); const copy = (await (await reuse(request('POST'), params(f.chapterId, f.root.id))).json()).data;
    const document = defaultLayoutDocument('single_person');
    const fetchMock = vi.fn().mockResolvedValue(new Response(new Uint8Array([137, 80, 78, 71])));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const denied = await draftPreview(request('POST', { chapterId: f.chapterId, slideId: copy.id, previewMode: 'draft', document }), { params: Promise.resolve({ slideKey: copy.slideKey }) });
      expect(denied.status).toBe(409); expect((await denied.json()).code).toBe('COPY_FOLLOWS_ORIGINAL'); expect(fetchMock).not.toHaveBeenCalled();
      const layout = await db().masterLayout.create({ data: { chapterId: f.chapterId, name: 'Synthetic Layout', document, createdBy: f.user.id } });
      const before = await db().slideDefinition.findUniqueOrThrow({ where: { id: copy.id } });
      const result = await applyLayout(request('POST', { masterLayoutId: layout.id, expectedUpdatedAt: layout.updatedAt.toISOString(), scope: 'MEMBER_SLIDES' }), { params: Promise.resolve({ chapterId: f.chapterId }) });
      expect(result.status).toBe(200); expect(await db().slideDefinition.findUniqueOrThrow({ where: { id: copy.id } })).toEqual(before);
      expect((await db().slideDefinition.findUniqueOrThrow({ where: { id: f.root.id } })).masterLayoutId).toBe(layout.id);
      await db().slideDefinition.update({ where: { id: f.root.id }, data: { masterLayoutId: null } });
    } finally { vi.unstubAllGlobals(); }
  });
  it.each([true, false])('a racing copy blocks delete/archive with a copy list and no asset or mapping cleanup (custom=%s)', async isCustom => {
    const f = await fixture();
    await db().slideDefinition.update({ where: { id: f.root.id }, data: { isCustom, config: { image: `/uploads/slide-content/${f.chapterId}/${f.root.id}/synthetic.png` } } });
    state.assetDelete.mockClear();
    const findFirst = db().slideDefinition.findFirst.bind(db().slideDefinition);
    const spy = vi.spyOn(db().slideDefinition, 'findFirst').mockImplementationOnce((async (args: Parameters<typeof findFirst>[0]) => {
      const result = await findFirst(args);
      await db().slideDefinition.create({ data: { chapterId: f.chapterId, slideKey: 'racing_copy', label: 'Racing Copy', section: 'Close', slideType: 'DESIGNATION', templateKey: 'single_person', copyOfSlideId: f.root.id } });
      return result;
    }) as unknown as typeof findFirst);
    try {
      const denied = await remove(request('DELETE'), params(f.chapterId, f.root.id));
      expect(denied.status).toBe(409); expect(await denied.json()).toMatchObject({ code: 'HAS_COPIES', copies: [{ label: 'Racing Copy' }] });
      expect(state.assetDelete).not.toHaveBeenCalled();
      expect(await db().roleSlideMapping.count({ where: { chapterId: f.chapterId, slideId: f.root.slideKey } })).toBe(1);
      expect(await db().slideDefinition.findUnique({ where: { id: f.root.id } })).not.toBeNull();
    } finally { spy.mockRestore(); }
  });
  it('conversion between read and content update refuses a stale independent edit', async () => {
    const f = await fixture();
    const findFirst = db().slideDefinition.findFirst.bind(db().slideDefinition);
    const spy = vi.spyOn(db().slideDefinition, 'findFirst').mockImplementationOnce((async (args: Parameters<typeof findFirst>[0]) => {
      const result = await findFirst(args);
      await db().slideDefinition.update({ where: { id: f.root.id }, data: { copyOfSlideId: f.later.id, config: {} } });
      return result;
    }) as unknown as typeof findFirst);
    try {
      const denied = await edit(request('PUT', { config: { title: 'Stale Independent Edit' } }), params(f.chapterId, f.root.id));
      expect(denied.status).toBe(409); expect((await denied.json()).code).toBe('COPY_FOLLOWS_ORIGINAL');
      expect((await db().slideDefinition.findUniqueOrThrow({ where: { id: f.root.id } })).config).toEqual({});
    } finally { spy.mockRestore(); }
  });
  it('PUT archive cannot bypass the original deletion guard', async () => {
    const f = await fixture(); await reuse(request('POST'), params(f.chapterId, f.root.id));
    const denied = await edit(request('PUT', { isArchived: true }), params(f.chapterId, f.root.id));
    expect(denied.status).toBe(409); expect((await denied.json()).code).toBe('HAS_COPIES');
    expect((await db().slideDefinition.findUniqueOrThrow({ where: { id: f.root.id } })).isArchived).toBe(false);
  });
  it.each([
    ['put-archive', false], ['delete-custom', false], ['delete-system', false],
    ['put-archive', true], ['delete-custom', true], ['delete-system', true],
  ])('blocks foreign self-FK dependents with a generic diagnostic and zero cleanup (%s, local copy=%s)', async (operation, localCopy) => {
    const f = await fixture(); const foreign = await fixture();
    state.session = { user: { id: f.user.id, role: 'CHAPTER_ADMIN', chapterId: f.chapterId, planKeys: [] } };
    if (operation === 'delete-system') await db().slideDefinition.update({ where: { id: f.root.id }, data: { isCustom: false } });
    const corrupt = await db().slideDefinition.create({ data: { chapterId: foreign.chapterId, slideKey: 'foreign-corrupt-copy', label: 'PRIVATE FOREIGN LABEL', section: 'PRIVATE FOREIGN SECTION', slideType: 'STATIC', templateKey: 'title_only', copyOfSlideId: f.root.id, displayOrder: 9876 } });
    if (localCopy) await db().slideDefinition.create({ data: { chapterId: f.chapterId, slideKey: 'local-copy', label: 'Local Copy', section: 'Close', slideType: 'STATIC', templateKey: 'title_only', copyOfSlideId: f.root.id } });
    const before = await db().slideDefinition.findUniqueOrThrow({ where: { id: f.root.id } });
    const mappings = await db().roleSlideMapping.findMany({ where: { chapterId: f.chapterId } });
    state.assetDelete.mockClear();
    try {
      const response = operation === 'put-archive' ? await edit(request('PUT', { isArchived: true }), params(f.chapterId, f.root.id)) : await remove(request('DELETE'), params(f.chapterId, f.root.id));
      expect(response.status).toBe(409);
      const body = await response.json();
      expect(body).toEqual({ code: 'COPY_INTEGRITY_ERROR', error: 'This slide has an invalid copy dependency. Contact an administrator.' });
      for (const privateValue of [corrupt.id, corrupt.label, corrupt.section, foreign.chapterId, '9876']) expect(JSON.stringify(body)).not.toContain(privateValue);
      expect(await db().slideDefinition.findUniqueOrThrow({ where: { id: f.root.id } })).toEqual(before);
      expect(await db().roleSlideMapping.findMany({ where: { chapterId: f.chapterId } })).toEqual(mappings);
      expect(state.assetDelete).not.toHaveBeenCalled();
    } finally { await db().slideDefinition.delete({ where: { id: corrupt.id } }); }
  });
  it('a retained mapping receipt cannot restore a mapping to a row converted into a copy', async () => {
    const f = await fixture();
    await db().slideDefinition.update({ where: { id: f.later.id }, data: { slideType: 'DESIGNATION', templateKey: 'single_person' } });
    const actor = { chapterId: f.chapterId, userId: f.user.id, role: 'CHAPTER_ADMIN', memberId: null, capabilities: ['roles.manage', 'ppt.edit'], permissionRevision: 'fixture' } as Parameters<typeof previewRoleSlideLinks>[1];
    const operations = [{ roleId: f.role.id, expectedMappingRevision: 0, mode: 'replace-confirmed' as const, mappings: [{ slideId: f.later.slideKey, templateKey: 'single_person', displayOrder: 1, displayMode: 'COMPANY_INFO' as const }] }];
    const reviewed = await previewRoleSlideLinks(f.chapterId, actor, { intent: 'manual', draftOperations: operations, confirmedRoleIds: [f.role.id] }, db());
    const applied = await applyRoleSlideLinks(f.chapterId, actor, { idempotencyKey: randomUUID(), previewToken: reviewed.previewToken!, operations, confirmedRoleIds: [f.role.id] }, db());
    await db().slideDefinition.update({ where: { id: f.root.id }, data: { copyOfSlideId: f.later.id, config: {} } });
    const before = await db().roleSlideMapping.findMany({ where: { chapterId: f.chapterId } });
    await expect(undoRoleSlideLinks(f.chapterId, actor, applied.receiptId, randomUUID(), db())).rejects.toMatchObject({ status: 409, details: { code: 'COPY_CANNOT_BE_MAPPED' } });
    expect(await db().roleSlideMapping.findMany({ where: { chapterId: f.chapterId } })).toEqual(before);
  });
});
