import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSlideDefinitions } from '../useSlideDefinitions';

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
