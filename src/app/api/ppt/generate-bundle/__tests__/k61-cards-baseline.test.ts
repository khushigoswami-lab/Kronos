import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { resolveAssetPathsDeep } from '@/lib/ppt/bundle';
import { CANONICAL_GLOBAL_TITLE, CANONICAL_INDIA_TITLE } from '@/lib/central-stats-resolver';

const mocks = vi.hoisted(() => ({
  definitions: vi.fn(), central: vi.fn(), submit: vi.fn(),
}));
vi.mock('@/lib/auth', () => ({ auth: async () => ({ user: { id: 'fixture-admin' } }) }));
vi.mock('@/lib/prisma', () => ({ prisma: {
  slideDefinition: { findMany: mocks.definitions },
  chapter: { findUnique: async () => null },
} }));
vi.mock('@/lib/ppt/jobs/authorization', () => ({
  authorizePptChapterAction: async () => ({ ok: true, chapterId: 'fixture-chapter' }),
}));
vi.mock('@/lib/central-stats', async () => ({
  ...await import('@/lib/central-stats-resolver'), getPlatformCentralStats: mocks.central,
}));
vi.mock('@/lib/ppt/jobs/client', async (original) => ({
  ...await original<typeof import('@/lib/ppt/jobs/client')>(), submitPptJob: mocks.submit,
}));

import { POST } from '../route';

type Config = Record<string, unknown>;
type Payload = { chapterId?: string; slides: Record<string, Config>; enabled: Record<string, boolean> };
const rows = [{ value: ' 01,002 ', label: 'EXACT' }];
const variants = [
  { name: 'absent', fields: {} },
  { name: 'populated', fields: { _cards: [{ stats: '[{"value":" 01,002 ","label":"EXACT"}]' }] } },
  { name: 'empty', fields: { _cards: [] } },
  { name: 'null', fields: { _cards: null } },
  { name: 'malformed', fields: { _cards: 'malformed' } },
];

/**
 * Explicit slide-building oracle from 60feeb110cc2:generate-bundle/route.ts.
 * The base has NO stats enrichment between enabled-dict handling and these
 * lines. The fixture has no private assets, external decks or chapter layouts;
 * those branches therefore leave slides alone. Do not call the new resolver
 * here: independence from that implementation is the differential guarantee.
 */
function baseSlideBuilding(incoming: Payload) {
  const payload: Record<string, unknown> = { ...incoming };
  delete payload.chapterId;
  // Base's no-private-assets branch, followed by its asset resolution step:
  const payloadWithPrivateAssets: Record<string, unknown> = payload;
  const resolvedPayload = resolveAssetPathsDeep(payloadWithPrivateAssets) as Record<string, unknown>;
  return { status: 202, slides: resolvedPayload.slides, error: null };
}

async function generate(body: Payload, stored: Config, key: string) {
  mocks.definitions.mockResolvedValue([{ slideKey: key, config: stored,
    isEnabled: true, isArchived: false, templateKey: 'stats' }]);
  const response = await POST(new NextRequest('http://localhost/api/ppt/generate-bundle', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }));
  return {
    status: response.status,
    slides: mocks.submit.mock.calls.at(-1)?.[0].payload.slides ?? null,
    error: response.status === 202 ? null : await response.json(),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.submit.mockResolvedValue({ jobId: 'fixture-job', chapterId: 'fixture-chapter', status: 'QUEUED' });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe('cards_baseline: submitted snapshot versus pre-MR slide-building oracle', () => {
  for (const key of ['slide_28_global_stats', 'slide_29_india_stats__clone_2']) {
    for (const central of ['valid', 'missing']) {
      for (const storedCards of variants) {
        for (const submittedCards of variants) {
          it(`${key}: stored=${storedCards.name}, submitted=${submittedCards.name}, central=${central}`, async () => {
            mocks.central.mockResolvedValue(central === 'valid'
              ? { available: true, globalStats: [{ value: '999', label: 'Central' }], indiaStats: [{ value: '888', label: 'Central' }] }
              : { available: false });
            const stored = { storedOnly: 'must never reach renderer', title: 'Stored title', hasOverride: false,
              stats: [{ value: '0', label: 'Stored' }], ...storedCards.fields };
            // Root-only slides participate in the authorised resolver contract.
            // Use an already resolved valid root for strict base byte parity;
            // flagless/unresolved root behaviour is checked separately below.
            // Card slides deliberately carry invalid root stats to prove bypass.
            const submitted = submittedCards.name === 'absent'
              ? { title: key.startsWith('slide_28') ? CANONICAL_GLOBAL_TITLE : CANONICAL_INDIA_TITLE,
                hasOverride: true, stats: rows, _k61_complete_stats: true }
              : { title: 'Submitted title', stats: 'invalid root', ...submittedCards.fields };
            const body = { chapterId: 'fixture-chapter', slides: { [key]: submitted }, enabled: { [key]: true } };
            const before = JSON.stringify({ body, stored });
            const expected = baseSlideBuilding(structuredClone(body));
            const actual = await generate(body, stored, key);
            // Compare serialised bytes, including property order and errors.
            expect(JSON.stringify(actual)).toBe(JSON.stringify(expected));
            expect(JSON.stringify({ body, stored })).toBe(before);
            expect(mocks.submit).toHaveBeenCalledTimes(1);
            const warnings = mocks.submit.mock.calls[0][0].payload.warnings;
            expect(warnings).toEqual(submittedCards.name === 'absent' ? [] : [{
              code: 'STATS_CARDS_PRESENT', slideCount: 1,
              cardCount: submittedCards.name === 'populated' ? 1 : 0,
            }]);
            expect(console.warn).toHaveBeenCalledTimes(submittedCards.name === 'absent' ? 0 : 1);
            if (warnings.length) expect(console.warn).toHaveBeenCalledWith(warnings[0]);
          });
        }
      }
    }
  }
});

it.each(variants)('flagless submitted root ignores stored flags and keys ($name)', async ({ fields }) => {
  mocks.central.mockResolvedValue({ available: false });
  const key = 'slide_28_global_stats';
  const actual = await generate({ slides: { [key]: { stats: rows } }, enabled: { [key]: true } },
    { hasOverride: false, title: 'Stored title', storedOnly: true, ...fields }, key);
  expect(actual).toEqual({ status: 202, error: null, slides: { [key]: {
    stats: rows, hasOverride: true, title: CANONICAL_GLOBAL_TITLE, _k61_complete_stats: true,
  } } });
  expect(mocks.submit.mock.calls[0][0].payload.warnings).toEqual([]);
});

it('does not create an absent submitted stats slide from stored cards or root config', async () => {
  mocks.central.mockResolvedValue({ available: false });
  const actual = await generate({ slides: {}, enabled: {} }, { _cards: [], stats: rows }, 'slide_28_global_stats');
  expect(JSON.stringify(actual)).toBe(JSON.stringify(baseSlideBuilding({ slides: {}, enabled: {} })));
});
