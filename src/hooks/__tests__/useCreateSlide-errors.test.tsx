import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCreateSlide } from '../useSlideDefinitions';

const clients: QueryClient[] = [];
afterEach(() => { clients.splice(0).forEach(client => client.clear()); vi.unstubAllGlobals(); });
const payload = { slideKey: 'rule-key', label: 'Rule', slideType: 'RULES_BASED', section: 'Clubs & Recognition', templateKey: 'multi_person', isEnabled: false, config: { threshold: 10 } };
function setup() {
  // Explicit create policy must override even an inherited automatic retry default.
  const client = new QueryClient({ defaultOptions: { mutations: { retry: 2, retryDelay: 0 }, queries: { retry: false } } });
  clients.push(client);
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, ...renderHook(() => useCreateSlide('chapter'), { wrapper }) };
}

describe('create safe API error transport', () => {
  it.each([
    ['SLIDE_CREATE_CONFLICT', 'Slides changed during creation. Keep your draft, reload slides and retry.'],
    ['SLIDE_KEY_CONFLICT', 'A slide with this key already exists, including Deleted slides. Restore it or choose a different key.'],
  ])('delivers actionable %s as Error without retries or cache invalidation', async (code, message) => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ code, error: message }), { status: 409 }));
    vi.stubGlobal('fetch', fetcher);
    const { client, result } = setup();
    client.setQueryData(['slide-definitions', 'chapter'], { data: [{ id: 'kept' }] });
    let error: unknown;
    await act(async () => { try { await result.current.mutateAsync(payload); } catch (caught) { error = caught; } });
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ message, code });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(client.getQueryState(['slide-definitions', 'chapter'])?.isInvalidated).toBe(false);
  });

  it.each([
    ['malformed JSON', '{broken', 409],
    ['null', 'null', 409],
    ['array', '[{"code":"SLIDE_CREATE_CONFLICT"}]', 409],
    ['primitive', '"private exception"', 409],
    ['unrecognized code', '{"code":"PRIVATE","error":"SQL credentials"}', 409],
    ['wrong code type', '{"code":{"nested":"SLIDE_CREATE_CONFLICT"},"error":"private"}', 409],
    ['internal error', '{"error":"Prisma exception at private-host"}', 500],
    ['wrong status', '{"code":"SLIDE_CREATE_CONFLICT","error":"private"}', 500],
    ['authorization error', '{"error":"private permission detail"}', 403],
  ])('sanitizes %s instead of leaking body/parser exceptions', async (_name, body, status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status })));
    const { result } = setup();
    await act(async () => { await expect(result.current.mutateAsync(payload)).rejects.toThrow(/^Failed to create slide$/); });
  });

  it('uses validated code guidance even if a recognized response carries unsafe error text', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: 'SLIDE_CREATE_CONFLICT', error: 'private SQL stack' }), { status: 409 })));
    const { result } = setup();
    await act(async () => { await expect(result.current.mutateAsync(payload)).rejects.toThrow('Slides changed during creation. Keep your draft, reload slides and retry.'); });
  });

  it('sanitizes fetch rejection and never retries a potentially completed POST', async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error('private TLS exception'));
    vi.stubGlobal('fetch', fetcher);
    const { result } = setup();
    await act(async () => { await expect(result.current.mutateAsync(payload)).rejects.toThrow(/^Failed to create slide$/); });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('preserves Slide Rules payload/result and chapter-scoped invalidation on success', async () => {
    const data = { data: { id: 'created-rule', ...payload } };
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(data), { status: 201 }));
    vi.stubGlobal('fetch', fetcher);
    const { client, result } = setup();
    client.setQueryData(['slide-definitions', 'chapter'], { data: [] });
    client.setQueryData(['slide-definitions', 'other'], { data: [] });
    await act(async () => { expect(await result.current.mutateAsync(payload)).toEqual(data); });
    expect(fetcher).toHaveBeenCalledWith('/api/chapters/chapter/slide-definitions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    expect(client.getQueryState(['slide-definitions', 'chapter'])?.isInvalidated).toBe(true);
    expect(client.getQueryState(['slide-definitions', 'other'])?.isInvalidated).toBe(false);
  });
});
