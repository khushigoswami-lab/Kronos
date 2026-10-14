import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ auth: vi.fn(), authorize: vi.fn(), findSlide: vi.fn(), findDefinitions: vi.fn(), findLayout: vi.fn(), update: vi.fn() }));
vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('@/lib/authorization/chapter-action', () => ({ authorizeChapterAction: mocks.authorize }));
vi.mock('@/lib/prisma', () => ({ prisma: {
  slideDefinition: { findFirst: mocks.findSlide, findMany: mocks.findDefinitions, update: mocks.update },
  masterLayout: { findFirst: mocks.findLayout },
} }));
import { PUT } from '../route';

const chapterId = 'fixture-chapter';
const root = { id: 'root', chapterId, slideKey: 'fixture_root', templateKey: 'external_pptx', config: {}, label: 'Root', isArchived: false };
const copy = { ...root, id: 'copy', slideKey: 'slide_copy_fixture', copyOfSlideId: 'root', label: 'Repeat' };
const params = (slideId: string) => ({ params: Promise.resolve({ chapterId, slideId }) });
const request = (body: unknown) => new NextRequest('http://fixture.invalid/slide', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

describe('L3 edit guards with L5 authorization and layout compatibility', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ user: { id: 'operator' } });
    mocks.authorize.mockResolvedValue({ ok: true, actor: { userId: 'operator', chapterId } });
    mocks.findSlide.mockResolvedValue(copy);
    mocks.findDefinitions.mockResolvedValue([root, copy]);
    mocks.update.mockResolvedValue({ ...copy, isEnabled: false });
  });

  it('rejects an exact copy layout edit before looking up a master while allowing its own switch', async () => {
    const denied = await PUT(request({ masterLayoutId: 'foreign-master' }), params(copy.id));
    expect(denied.status).toBe(409);
    expect(await denied.json()).toMatchObject({ code: 'COPY_FOLLOWS_ORIGINAL', originalId: root.id });
    expect(mocks.findLayout).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
    const allowed = await PUT(request({ isEnabled: false }), params(copy.id));
    expect(allowed.status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith({ where: { id: copy.id, chapterId, isArchived: false }, data: { isEnabled: false, updatedBy: 'operator' } });
  });

  it('keeps L5 incompatible-layout rejection on the original before mutation', async () => {
    mocks.findSlide.mockResolvedValue(root);
    mocks.findLayout.mockResolvedValue({ id: 'master', document: { version: 1, size: { w: 13.333, h: 7.5, unit: 'in' }, background: { type: 'theme' }, elements: [], slots: [], templateKey: 'title_only' } });
    const response = await PUT(request({ masterLayoutId: 'master' }), params(root.id));
    expect(response.status).toBe(422);
    expect(mocks.findLayout).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'master', chapterId, isArchived: false } }));
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('returns live authorization denial before revealing original copy metadata', async () => {
    mocks.authorize.mockResolvedValue({ ok: false, response: new Response(null, { status: 403 }) });
    expect((await PUT(request({ config: {} }), params(copy.id))).status).toBe(403);
    expect(mocks.findSlide).not.toHaveBeenCalled();
    expect(mocks.findDefinitions).not.toHaveBeenCalled();
    expect(mocks.findLayout).not.toHaveBeenCalled();
  });
});
