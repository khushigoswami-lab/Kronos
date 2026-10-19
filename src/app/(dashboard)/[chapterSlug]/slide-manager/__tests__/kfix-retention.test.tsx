import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DragEndEvent } from '@dnd-kit/core';
import type { SlideDefinition } from '@/hooks/useSlideDefinitions';
import userEvent from '@testing-library/user-event';
import { layoutFixture } from './layout-fixture';

// Real page, rows, drag handler, queries and mutations; mock only transport/panels.
const harness = vi.hoisted(() => ({ dragEnd: undefined as ((event: DragEndEvent) => void) | undefined }));
const feedback = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('sonner', () => ({ toast: feedback }));
vi.mock('@dnd-kit/core', async original => {
  const real = await original<typeof import('@dnd-kit/core')>();
  return { ...real, DndContext: (props: React.ComponentProps<typeof real.DndContext>) => {
    harness.dragEnd = props.onDragEnd; return <real.DndContext {...props} />;
  } };
});
vi.mock('@/contexts/ChapterContext', () => ({ useChapterContext: () => ({ selectedChapterId: 'chapter' }) }));
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { role: 'CHAPTER_ADMIN' } } }) }));
vi.mock('@/hooks/useSlideHealth', () => ({ useSlideHealth: () => ({ data: { rows: [] } }) }));
vi.mock('../SlideContentPanel', () => ({ SlideContentPanel: () => null }));
vi.mock('../SlidePreviewPanel', () => ({ SlidePreviewPanel: () => null }));
vi.mock('../SequencesPanel', () => ({ SequencesPanel: () => null }));
vi.mock('@/components/ppt/GenerateDeckPanel', () => ({ GenerateDeckPanel: () => null }));
vi.mock('@/components/slide-manager/AddSlideDialog', () => ({ AddSlideDialog: () => null }));
import SlideManagerPage from '../page';

function slide(id: string, order: number, extra: Partial<SlideDefinition> = {}): SlideDefinition {
  return { id, chapterId: 'chapter', slideKey: id, label: id, section: 'Opening', displayOrder: order,
    slideType: 'STATIC', templateKey: 'blank', isCustom: true, isEnabled: true, config: {}, masterLayoutId: null, ...extra };
}
let rows: SlideDefinition[];
let client: QueryClient;
let failRestore: boolean;
let failReads: boolean;
let failLayoutReads: boolean;
let serverExtraCopy: boolean;
let posts: Array<{ expectedRevision: string; changes: Array<{ id: string; isEnabled: boolean; section: string }> }>;
const sections = ['Opening'];
beforeEach(() => {
  vi.stubGlobal('confirm', vi.fn(() => true));
  window.history.replaceState({}, '', '/fixture/slide-manager');
  rows = [slide('root', 1, { copies: [{ id: 'copy', slideKey: 'copy', label: 'copy', section: 'Opening', displayOrder: 2 }] }),
    slide('copy', 2, { copyOfSlideId: 'root', copyOf: { id: 'root', slideKey: 'root', label: 'root', section: 'Opening', displayOrder: 1 }, isEnabled: false }),
    slide('unrelated', 3)];
  failRestore = false; failReads = false; failLayoutReads = false; serverExtraCopy = false;
  posts = [];
  feedback.success.mockClear(); feedback.error.mockClear();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/layout')) {
      const revision = layoutFixture(rows, sections).revision;
      if (init?.method === 'POST') {
        const { changes, expectedRevision } = JSON.parse(String(init.body));
        posts.push({ changes, expectedRevision });
        if (expectedRevision !== revision) return Response.json({ code: 'STALE_LAYOUT' }, { status: 409 });
        rows = rows.map(row => ({ ...row, ...changes.find((change: { id: string }) => change.id === row.id) }));
      }
      if (failLayoutReads) return Response.json({ error: 'Unavailable' }, { status: 500 });
      return Response.json(layoutFixture(rows, sections));
    }
    if (url.endsWith('slide-sections')) return { ok: true, json: async () => ({ sections }) };
    if (init?.method === 'PUT') {
      const body = JSON.parse(String(init.body));
      rows = rows.map(row => url.endsWith(`/${row.id}`) ? { ...row, ...body } : row);
      return { ok: true, json: async () => ({ success: true }) };
    }
    if (init?.method === 'DELETE') {
      const id = url.split('/').at(-1)!.split('?')[0];
      const ids = url.includes('deleteAllCopies') ? ['root', 'copy'] : [id];
      if (serverExtraCopy) { rows.push(slide('new-copy', 4, { copyOfSlideId: 'root' })); ids.push('new-copy'); }
      rows = rows.map(row => ids.includes(row.id) ? { ...row, isArchived: true, archiveBatchId: 'fixture-batch', archivedAt: new Date().toISOString() } : row);
      return { ok: true, json: async () => ({ archived: true, deletedSlideIds: ids }) };
    }
    if (url.endsWith('/restore')) {
      if (failRestore) return { ok: false, json: async () => ({ error: 'Restore failed' }) };
      const { slideIds } = JSON.parse(String(init?.body));
      rows = rows.map(row => slideIds.includes(row.id) ? { ...row, isArchived: false, archiveBatchId: null, archivedAt: null } : row);
      return { ok: true, json: async () => ({ restoredSlideIds: slideIds, data: rows.filter(row => slideIds.includes(row.id)) }) };
    }
    if (url.includes('slide-definitions?')) {
      if (failReads) return { ok: false, json: async () => ({}) };
      return { ok: true, json: async () => ({ data: rows.filter(row => url.includes('includeArchived=true') || !row.isArchived).map(row => ({ ...row })), sections }) };
    }
    throw new Error(`Unexpected fixture request: ${url}`);
  });
});
afterEach(() => { client.clear(); vi.unstubAllGlobals(); });
const order = () => screen.getAllByRole('button', { name: /^Preview / }).map(button => button.getAttribute('aria-label')!.replace('Preview ', ''));
async function open() {
  const view = render(<QueryClientProvider client={client}><SlideManagerPage /></QueryClientProvider>);
  await screen.findByRole('button', { name: 'Preview unrelated' });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Preview unrelated' })).toBeEnabled()); return view;
}
async function deleteAll() {
  fireEvent.click(screen.getByRole('button', { name: 'Delete root' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Delete Slide & All Copies' }));
  // The modal hides background rows before the asynchronous archive commits.
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await waitFor(() => expect(feedback.success.mock.calls.some(([, options]) => options?.action?.label === 'Undo')).toBe(true));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Preview root' })).not.toBeInTheDocument());
}
async function undo() {
  const call = feedback.success.mock.calls.find(([, options]) => options?.action?.label === 'Undo')!;
  await act(async () => { await call[1].action.onClick(); });
}

describe('K1.4 local draft and persistent recovery', () => {
  it('clean Undo preserves the foreign snapshot fields and sends its revision on later Save', async () => {
    await open(); await deleteAll();
    rows = rows.map(row => row.id === 'unrelated' ? { ...row, isEnabled: false } : row.id === 'root' ? { ...row, section: 'Foreign', isEnabled: false } : row);
    await undo();
    const revision = layoutFixture(rows, sections).revision;
    expect(within(document.getElementById('slide-unrelated')!).getByRole('switch')).not.toBeChecked();
    expect(within(document.getElementById('slide-root')!).getByRole('switch')).not.toBeChecked();
    expect(screen.getByRole('button', { name: /^Foreign/ }).parentElement!.parentElement).toContainElement(document.getElementById('slide-root'));
    act(() => harness.dragEnd!({ active: { id: 'unrelated' }, over: { id: 'copy' } } as DragEndEvent));
    fireEvent.click(screen.getByRole('button', { name: /^Save Changes/ }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0].expectedRevision).toBe(revision);
    expect(posts[0].changes.find(row => row.id === 'unrelated')!.isEnabled).toBe(false);
    expect(posts[0].changes.find(row => row.id === 'root')).toMatchObject({ section: 'Foreign', isEnabled: false });
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Unsaved changes' })).not.toBeInTheDocument());
  });
  it('dirty archive then Discard then Undo never resurrects discarded section edits', async () => {
    rows.push(slide('closing', 4, { section: 'Closing' }));
    await open();
    // The real move handler creates an unsaved section edit.
    await userEvent.click(screen.getByRole('button', { name: 'Move root to a different section' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Closing' }));
    expect(screen.getByRole('status', { name: 'Unsaved changes' })).toBeVisible();
    await deleteAll();
    fireEvent.click(screen.getByRole('button', { name: /Discard/ }));
    await undo();
    expect(screen.getByRole('button', { name: /^Opening/ }).parentElement!.parentElement).toContainElement(document.getElementById('slide-root'));
    expect(screen.queryByRole('status', { name: 'Unsaved changes' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Slide' })).toBeEnabled();
  });
  it('custom archive and Undo keep a dirty order without absorbing a foreign revision', async () => {
    await open();
    act(() => harness.dragEnd!({ active: { id: 'unrelated' }, over: { id: 'root' } } as DragEndEvent));
    const before = order();
    rows = rows.map(row => row.id === 'unrelated' ? { ...row, isEnabled: false } : row);
    await deleteAll(); await undo();
    await waitFor(() => expect(order()).toEqual(before));
    fireEvent.click(screen.getByRole('button', { name: /^Save Changes/ }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Slide Manager changed elsewhere'));
    expect(rows.find(row => row.id === 'unrelated')!.isEnabled).toBe(false);
    expect(order()).toEqual(before);
  }, 15_000);
  it('the restore receipt stays visible when the layout refresh fails', async () => {
    await open(); await deleteAll(); failLayoutReads = true; await undo();
    expect(await screen.findByRole('button', { name: 'Preview root' })).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent('Change saved, but refresh failed');
    expect(screen.getByRole('button', { name: 'Add Slide' })).toBeDisabled();
    expect(posts).toHaveLength(0);
  }, 15_000);
  it('toggle plus drag then delete-all/Undo restores local order, flags and unrelated draft without reload', async () => {
    await open();
    const toggle = within(document.getElementById('slide-root')!).getByRole('switch');
    fireEvent.click(toggle); await waitFor(() => expect(toggle).toBeEnabled()); expect(toggle).not.toBeChecked();
    act(() => harness.dragEnd!({ active: { id: 'unrelated' }, over: { id: 'root' } } as DragEndEvent));
    const before = order(); expect(before[0]).toBe('unrelated');
    await deleteAll(); expect(order()).toEqual(['unrelated']);
    await undo(); await waitFor(() => expect(order()).toEqual(before));
    expect(within(document.getElementById('slide-root')!).getByRole('switch')).not.toBeChecked();
    expect(within(document.getElementById('slide-copy')!).getByRole('switch')).not.toBeChecked();
    expect(screen.getByRole('status', { name: 'Unsaved changes' })).toBeVisible();
  }, 15_000);
  it('ordinary custom delete/Undo also restores a toggled local row', async () => {
    await open(); const toggle = within(document.getElementById('slide-unrelated')!).getByRole('switch');
    fireEvent.click(toggle); await waitFor(() => expect(toggle).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Delete unrelated' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Preview unrelated' })).not.toBeInTheDocument());
    await undo(); await screen.findByRole('button', { name: 'Preview unrelated' });
    expect(within(document.getElementById('slide-unrelated')!).getByRole('switch')).not.toBeChecked();
  });
  it('offers batch recovery after toast disappears and page remounts with an empty query cache', async () => {
    const view = await open(); await deleteAll(); view.unmount(); feedback.success.mockClear();
    client.clear(); await open();
    fireEvent.click(screen.getByRole('button', { name: /Deleted slides/ }));
    const recovery = await screen.findByRole('button', { name: /Restore root/ });
    fireEvent.click(recovery); await screen.findByRole('button', { name: 'Preview root' });
    expect(order()).toEqual(['root', 'copy', 'unrelated']);
    expect(within(document.getElementById('slide-copy')!).getByRole('switch')).not.toBeChecked();
  });
  it('failed restore keeps archived slides hidden and reports failure', async () => {
    await open(); await deleteAll(); failRestore = true; await undo();
    expect(screen.queryByRole('button', { name: 'Preview root' })).not.toBeInTheDocument();
    expect(feedback.error).toHaveBeenCalled();
  });
  it('restore remains visible even when the post-mutation list refresh fails', async () => {
    await open(); const toggle = within(document.getElementById('slide-root')!).getByRole('switch');
    fireEvent.click(toggle); await waitFor(() => expect(toggle).toBeEnabled());
    await deleteAll(); failReads = true; await undo(); await screen.findByRole('button', { name: 'Preview root' });
  });
  it('uses server-returned IDs when another copy appeared after confirmation', async () => {
    await open(); const toggle = within(document.getElementById('slide-root')!).getByRole('switch');
    fireEvent.click(toggle); await waitFor(() => expect(toggle).toBeEnabled()); serverExtraCopy = true;
    await deleteAll(); await undo(); await screen.findByRole('button', { name: 'Preview new-copy' });
  });
});
