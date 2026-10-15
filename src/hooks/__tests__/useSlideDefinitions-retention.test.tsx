import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useRestoreSlides, useSlideDefinitions, type SlideDefinitionsResponse } from '../useSlideDefinitions';

afterEach(() => vi.unstubAllGlobals());
describe('K1.4 persistent archive inventory and restore cache', () => {
  it('keeps archive inventory separate from ordinary pickers, including disabled archives', async () => {
    const fetcher = vi.fn(async (url: string) => ({ ok: true, json: async () => ({
      data: url.includes('includeArchived=true') ? [{ id: 'deleted', isArchived: true, isEnabled: false }] : [{ id: 'live' }], sections: [],
    }) }));
    vi.stubGlobal('fetch', fetcher);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const live = renderHook(() => useSlideDefinitions('chapter', false, true), { wrapper });
    const archive = renderHook(() => useSlideDefinitions('chapter', false, true, true), { wrapper });
    await waitFor(() => expect(archive.result.current.isSuccess && live.result.current.isSuccess).toBe(true));
    expect(archive.result.current.data?.data.map(slide => slide.id)).toEqual(['deleted']);
    expect(live.result.current.data?.data.map(slide => slide.id)).toEqual(['live']);
    expect(fetcher.mock.calls.map(([url]) => url)).toContain('/api/chapters/chapter/slide-definitions?enabledOnly=false&includeArchived=true');
    client.clear();
  });
  it('updates every owned inventory without adding disabled slides to enabled-only caches or another chapter', async () => {
    const restored = { id: 'deleted', isEnabled: false, isArchived: false, displayOrder: 2, section: 'Opening' };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ restoredSlideIds: ['deleted'], data: [restored] }) }));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    for (const key of [['slide-definitions', 'chapter', false, false], ['slide-definitions', 'chapter', true, false], ['slide-definitions', 'chapter', false, true], ['slide-definitions', 'other', false, false]]) {
      client.setQueryData(key, { data: [], sections: [] });
    }
    const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const hook = renderHook(() => useRestoreSlides('chapter'), { wrapper });
    await act(async () => { await hook.result.current.mutateAsync(['deleted']); });
    const rows = (chapter: string, enabled: boolean, archived: boolean) => client.getQueryData<SlideDefinitionsResponse>(['slide-definitions', chapter, enabled, archived])!.data;
    expect(rows('chapter', false, false)).toEqual([restored]); expect(rows('chapter', false, true)).toEqual([restored]);
    expect(rows('chapter', true, false)).toEqual([]); expect(rows('other', false, false)).toEqual([]);
    client.clear();
  });
});
