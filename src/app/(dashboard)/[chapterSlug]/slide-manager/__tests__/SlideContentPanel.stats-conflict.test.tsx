import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SlideDefinition } from '@/hooks/useSlideDefinitions';

const mocks = vi.hoisted(() => ({ save: vi.fn(), fetch: vi.fn() }));
vi.mock('@/hooks/useSlideDefinitions', () => ({
  useUpdateSlide: () => ({ isPending: false, mutateAsync: mocks.save }),
}));
vi.mock('@/hooks/useSlideSchemas', () => ({
  useSchemaForSlide: () => ({
    schema: { fields: [{ key: 'stats', label: 'Stats', type: 'stat_list' }] },
    isLoading: false, error: null,
  }),
}));

import { SlideContentPanel } from '../SlideContentPanel';

const slide = {
  id: 'stats', chapterId: 'fixture', slideKey: 'slide_28_global_stats',
  label: 'Global', slideType: 'DATA_DRIVEN', section: 'Stats', templateKey: 'stats',
  displayOrder: 28, isEnabled: true, isCustom: false, masterLayoutId: null,
  config: { hasOverride: true, stats: [{ value: '100', label: 'Original' }] },
} as SlideDefinition;
const latestConfig = { hasOverride: true, stats: [{ value: '200', label: 'Latest saved' }] };
const conflictMessage = 'Stats changed. Reload and try again.';
const props = { slide, chapterId: 'fixture', open: true, onOpenChange: vi.fn(), onSaved: vi.fn() };

function response(config = slide.config, revision = 3, centralValue = '999') {
  return new Response(JSON.stringify({ data: {
    config, statsConfigVersion: revision, cardsPresent: false,
    centralStats: { available: true, revision: 4, globalStats: [{ value: centralValue, label: 'Central' }] },
  } }));
}

async function conflict() {
  const view = render(<SlideContentPanel {...props} />);
  await waitFor(() => expect(screen.getByLabelText('Stat 1 value')).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Stat 1 value'), { target: { value: 'My draft' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText(conflictMessage);
  return view;
}

async function reload() {
  mocks.fetch.mockResolvedValueOnce(response(latestConfig, 8, '1234'));
  fireEvent.click(screen.getByRole('button', { name: 'Load the latest version' }));
  await screen.findByRole('button', { name: 'Keep my values' });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.fetch.mockReset().mockResolvedValueOnce(response());
  mocks.save.mockReset()
    .mockRejectedValueOnce(Object.assign(new Error(conflictMessage), { status: 409, code: 'STATS_VERSION_CONFLICT' }))
    .mockResolvedValue({ data: { statsConfigVersion: 9 } });
  vi.stubGlobal('fetch', mocks.fetch);
});
afterEach(() => vi.unstubAllGlobals());

// Restoring the old setStatsLoaded(false) branch must fail this test.
it('409 offers an in-place reload while keeping the draft and controls usable', async () => {
  await conflict();
  expect(screen.getByRole('button', { name: 'Load the latest version' })).toBeEnabled();
  expect(screen.getByLabelText('Stat 1 value')).toHaveValue('My draft');
  expect(screen.getByLabelText('Stat 1 value')).toBeEnabled();
  expect(screen.getByRole('button', { name: /Central Values.*Standard platform/ })).toBeEnabled();
  expect(screen.getByRole('button', { name: /Customize for Chapter/ })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  expect(mocks.fetch).toHaveBeenCalledTimes(1);
  expect(props.onOpenChange).not.toHaveBeenCalled();
});

// Omitting either the refetch or the new CAS revision must fail this test.
it('reload retains edits and Keep my values saves against the newly loaded revision', async () => {
  await conflict();
  await reload();
  expect(mocks.fetch).toHaveBeenLastCalledWith('/api/chapters/fixture/slide-definitions/stats?stats=true');
  expect(mocks.fetch).toHaveBeenCalledTimes(2);
  expect(screen.getByLabelText('Stat 1 value')).toHaveValue('My draft');
  expect(mocks.save).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByLabelText('Stat 1 label'), { target: { value: 'Still editable' } });
  fireEvent.click(screen.getByRole('button', { name: 'Keep my values' }));
  await screen.findByText(/^Saved /);
  expect(mocks.save).toHaveBeenLastCalledWith({ slideId: 'stats', expectedRevision: 8,
    config: { hasOverride: true, stats: [{ value: 'My draft', label: 'Still editable' }] } });
  expect(screen.queryByRole('button', { name: 'Use latest' })).not.toBeInTheDocument();
});

// Keeping the old draft on Use latest, or failing to reset dirty, must fail.
it('Use latest replaces the draft with the new saved baseline without saving', async () => {
  await conflict();
  await reload();
  fireEvent.click(screen.getByRole('button', { name: 'Use latest' }));
  expect(screen.getByLabelText('Stat 1 value')).toHaveValue('200');
  expect(screen.getByLabelText('Stat 1 label')).toHaveValue('Latest saved');
  expect(screen.queryByText('Unsaved')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  expect(screen.queryByText(conflictMessage)).not.toBeInTheDocument();
  expect(mocks.save).toHaveBeenCalledTimes(1);
});

// Reusing the old central snapshot must fail even when saved config is unchanged.
it('reload refreshes central values as well as the saved slide values', async () => {
  await conflict();
  await reload();
  fireEvent.click(screen.getByRole('button', { name: 'Use latest' }));
  fireEvent.click(screen.getByRole('button', { name: /Central Values.*Standard platform/ }));
  expect(screen.getByText('1234')).toBeVisible();
  expect(screen.queryByText('999')).not.toBeInTheDocument();
});

// Replacing the draft at fetch completion must fail for edits made during reload.
it('edits made during reload survive until the user chooses Use latest', async () => {
  await conflict();
  let finish!: (response: Response) => void;
  mocks.fetch.mockReturnValueOnce(new Promise<Response>(resolve => { finish = resolve; }));
  fireEvent.click(screen.getByRole('button', { name: 'Load the latest version' }));
  fireEvent.change(screen.getByLabelText('Stat 1 value'), { target: { value: 'Edited during reload' } });
  await act(async () => finish(response(latestConfig, 8)));
  await screen.findByRole('button', { name: 'Use latest' });
  expect(screen.getByLabelText('Stat 1 value')).toHaveValue('Edited during reload');
});

// Clearing statsLoaded on a reload failure recreates the lockout and must fail.
it('a failed reload retains the draft and allows retrying the load', async () => {
  await conflict();
  mocks.fetch.mockRejectedValueOnce(new Error('Reload failed'));
  fireEvent.click(screen.getByRole('button', { name: 'Load the latest version' }));
  await screen.findByText('Reload failed');
  expect(screen.getByLabelText('Stat 1 value')).toBeEnabled();
  expect(screen.getByLabelText('Stat 1 value')).toHaveValue('My draft');
  expect(screen.getByRole('button', { name: 'Load the latest version' })).toBeEnabled();
  await reload();
  expect(screen.getByLabelText('Stat 1 value')).toHaveValue('My draft');
});

// Removing the session check must allow an old reload to overwrite the new session.
it('ignores a pending conflict reload after closing and reopening the sheet', async () => {
  const view = await conflict();
  let finish!: (response: Response) => void;
  mocks.fetch.mockReturnValueOnce(new Promise<Response>(resolve => { finish = resolve; }));
  fireEvent.click(screen.getByRole('button', { name: 'Load the latest version' }));
  view.rerender(<SlideContentPanel {...props} open={false} />);
  mocks.fetch.mockResolvedValueOnce(response(slide.config, 10));
  view.rerender(<SlideContentPanel {...props} />);
  await waitFor(() => expect(screen.getByLabelText('Stat 1 value')).toBeEnabled());
  await act(async () => finish(response(latestConfig, 8)));
  expect(screen.getByLabelText('Stat 1 value')).toHaveValue('100');
  expect(screen.queryByRole('button', { name: 'Use latest' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Stat 1 value'), { target: { value: 'New session' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText(/^Saved /);
  expect(mocks.save).toHaveBeenLastCalledWith(expect.objectContaining({ expectedRevision: 10 }));
});
