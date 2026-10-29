import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSlideDefinitions, useUpdateSlide } from '../useSlideDefinitions';

afterEach(() => vi.unstubAllGlobals());
describe('slide definition picker copy visibility', () => {
  it('hides copies from default role/layout pickers and shows them in explicit Slide Manager inventory', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [{ id: 'root', copyOfSlideId: null }, { id: 'copy', copyOfSlideId: 'root' }], sections: [] }) });
    vi.stubGlobal('fetch', fetcher);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const picker = renderHook(() => useSlideDefinitions('chapter'), { wrapper });
    await waitFor(() => expect(picker.result.current.isSuccess).toBe(true));
    expect(picker.result.current.data?.data.map(row => row.id)).toEqual(['root']);
    const inventory = renderHook(() => useSlideDefinitions('chapter', false, true), { wrapper });
    await waitFor(() => expect(inventory.result.current.isSuccess).toBe(true));
    expect(inventory.result.current.data?.data.map(row => row.id)).toEqual(['root', 'copy']);
    client.clear();
  });
});

describe('NOTE-HOOK description-only requests', () => {
  function setup() {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { id: 's1', config: {} } }) });
    vi.stubGlobal('fetch', fetcher);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const hook = renderHook(() => useUpdateSlide('chapter'), { wrapper });
    const bodies = () => fetcher.mock.calls.map(([target, init]) => [target, init.method, init.body]);
    return { fetcher, client, hook, bodies };
  }

  it('NOTE-HOOK a note request carries only the description', async () => {
    const { client, hook, bodies } = setup();
    await act(async () => {
      await hook.result.current.mutateAsync({ slideId: 's1', description: 'VP', deferInvalidation: true } as never);
    });
    await act(async () => {
      await hook.result.current.mutateAsync({ slideId: 's1', description: null, deferInvalidation: true } as never);
    });
    expect(bodies()).toEqual([
      ['/api/chapters/chapter/slide-definitions/s1', 'PUT', '{"description":"VP"}'],
      ['/api/chapters/chapter/slide-definitions/s1', 'PUT', '{"description":null}'],
    ]);
    client.clear();
  });

  it('NOTE-HOOK a note mixed with other fields fails before fetch', async () => {
    const { fetcher, client, hook } = setup();
    await expect(
      hook.result.current.mutateAsync({ slideId: 's1', description: 'VP', config: { image: '/a.png' } } as never),
    ).rejects.toThrow('A note update cannot carry other slide fields');
    await expect(
      hook.result.current.mutateAsync({ slideId: 's1', description: 'VP', label: 'X' } as never),
    ).rejects.toThrow('A note update cannot carry other slide fields');
    expect(fetcher).not.toHaveBeenCalled();
    client.clear();
  });

  it('NOTE-HOOK ordinary updates keep their exact payload', async () => {
    const { client, hook, bodies } = setup();
    await act(async () => {
      await hook.result.current.mutateAsync({ slideId: 's1', config: { a: 1 }, expectedRevision: 2 });
    });
    await act(async () => {
      await hook.result.current.mutateAsync({ slideId: 's1', masterLayoutId: null });
    });
    expect(bodies()).toEqual([
      ['/api/chapters/chapter/slide-definitions/s1', 'PUT', JSON.stringify({ config: { a: 1 }, expectedRevision: 2 })],
      ['/api/chapters/chapter/slide-definitions/s1', 'PUT', '{"masterLayoutId":null}'],
    ]);
    client.clear();
  });
});
