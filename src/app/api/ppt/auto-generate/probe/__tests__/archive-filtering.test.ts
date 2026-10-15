import { NextRequest } from 'next/server';
import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ definitions: vi.fn(), submit: vi.fn() }));
vi.mock('@/lib/auth', () => ({ auth: vi.fn(async () => ({ user: { id: 'fixture-editor' } })) }));
vi.mock('@/lib/authorization/chapter-action', () => ({
  authorizePlatformAction: vi.fn(async () => ({ ok: true })),
  authorizeChapterAction: vi.fn(async () => ({ ok: true })),
}));
vi.mock('@/lib/prisma', () => ({ prisma: {
  chapter: { findUnique: vi.fn(async () => ({ id: 'chapter-a', name: 'Fixture', slug: 'fixture' })) },
  member: { findMany: vi.fn(async () => []) }, slideDefinition: { findMany: mocks.definitions },
} }));
vi.mock('@/lib/ppt', () => ({
  buildDesignationSlides: vi.fn(), buildRulesBasedSlides: vi.fn(), buildDataDrivenSlides: vi.fn(),
}));
vi.mock('@/lib/ppt/seating-members', () => ({ loadPublishedSeatingMembers: vi.fn(async () => []) }));
vi.mock('@/lib/ppt/bundle', () => ({
  prepareExternalPptxPayload: vi.fn(() => ({})), resolveAssetPathsDeep: (payload: unknown) => payload,
  collectExternalAttachments: vi.fn(async () => []),
}));
vi.mock('@/lib/ppt/jobs/fingerprint', () => ({ createPptJobFingerprint: vi.fn(() => 'fixture-fingerprint') }));
vi.mock('@/lib/ppt/jobs/client', () => ({ submitPptJob: mocks.submit }));
vi.mock('@/lib/ppt/jobs/types', () => ({ addPublicPptJobUrls: (job: unknown) => job }));
import { GET } from '../route';

beforeEach(() => { vi.clearAllMocks(); mocks.submit.mockResolvedValue({ id: 'fixture-job' }); });
it('submits an explicit false for archived enabled slides and excludes them from deck order', async () => {
  mocks.definitions.mockResolvedValue([
    { slideKey: 'slide_46a_power_slots', isEnabled: true, isArchived: true },
    { slideKey: 'live', isEnabled: true, isArchived: false },
    { slideKey: 'disabled', isEnabled: false, isArchived: false },
  ]);
  const response = await GET(new NextRequest('http://fixture.invalid/api/ppt/auto-generate/probe?chapterId=chapter-a&phase=submit'));
  expect(response.status).toBe(200);
  expect(mocks.submit.mock.calls[0][0].payload).toMatchObject({
    enabled: { slide_46a_power_slots: false, live: true, disabled: false }, slide_order: ['live', 'disabled'],
  });
});
