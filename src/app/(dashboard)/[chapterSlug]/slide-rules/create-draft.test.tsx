import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import Page from './page';

vi.mock('next/navigation', () => ({ useParams: () => ({ chapterSlug: 'kronos' }), useSearchParams: () => new URLSearchParams() }));
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { id: 'actor', role: 'SUPER_ADMIN', chapterId: 'chapter' } }, status: 'authenticated' }) }));
vi.mock('next/link', () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock('@/contexts/ChapterContext', () => ({ useChapterContext: () => ({ selectedChapterId: 'chapter', selectedChapter: { slug: 'kronos' } }) }));
vi.mock('@/hooks/useRoleDefinitions', () => ({ useRoleDefinitions: () => ({ data: { data: [] } }), useUpdateRole: () => ({ mutateAsync: vi.fn() }) }));
vi.mock('@/hooks/useScoringRules', () => ({ useChapterScoringRules: () => ({ data: undefined }), useUpdateChapterScoringRules: () => ({ mutateAsync: vi.fn() }) }));
// Keep useCreateSlide real; this isolates only the page's unrelated inventory GET.
vi.mock('@/hooks/useSlideDefinitions', async importOriginal => ({
  ...await importOriginal<typeof import('@/hooks/useSlideDefinitions')>(),
  useSlideDefinitions: () => ({ data: { data: [] } }),
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const clients: QueryClient[] = [];
afterEach(() => { clients.splice(0).forEach(client => client.clear()); vi.unstubAllGlobals(); vi.clearAllMocks(); });
function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  clients.push(client);
  let resolve!: (response: Response) => void;
  const pending = new Promise<Response>(yes => { resolve = yes; });
  const fetcher = vi.fn().mockReturnValueOnce(pending).mockResolvedValueOnce(new Response(JSON.stringify({ data: { id: 'created-rule' } }), { status: 201 }));
  vi.stubGlobal('fetch', fetcher);
  render(<QueryClientProvider client={client}><Page /></QueryClientProvider>);
  return { fetcher, resolve };
}
const conflict = () => new Response(JSON.stringify({ code: 'SLIDE_KEY_CONFLICT', error: 'A slide with this key already exists, including Deleted slides. Restore it or choose a different key.' }), { status: 409 });

describe('Slide Rules create callers with actual hook errors', () => {
  it('retains custom rule fields after conflict and closes/reset only on explicit successful retry', async () => {
    const { fetcher, resolve } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Add New Rule' }));
    fireEvent.change(screen.getByLabelText('Rule / Slide Name'), { target: { value: 'Draft rule' } });
    const dialog = screen.getByRole('dialog');
    const submit = within(dialog).getByRole('button', { name: /Create/i });
    fireEvent.click(submit);
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    expect(submit).toBeDisabled();
    expect(dialog).toBeInTheDocument();
    await act(async () => resolve(conflict()));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/Deleted slides.*Restore it/i)));
    expect(screen.getByLabelText('Rule / Slide Name')).toHaveValue('Draft rule');
    expect(submit).toBeEnabled();
    expect(fetcher).toHaveBeenCalledTimes(1);
    fireEvent.click(submit);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole('button', { name: 'Add New Rule' }));
    expect(screen.getByLabelText('Rule / Slide Name')).toHaveValue('');
  });

  it('retains club-tier edits after conflict and closes on successful retry', async () => {
    const { fetcher, resolve } = setup();
    await userEvent.click(screen.getAllByRole('button', { name: /Edit Rules/i })[0]);
    fireEvent.change(screen.getByLabelText('Slide Display Title'), { target: { value: 'Draft club title' } });
    const submit = screen.getByRole('button', { name: 'Save Changes' });
    fireEvent.click(submit);
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    await act(async () => resolve(conflict()));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/Deleted slides.*Restore it/i)));
    expect(screen.getByLabelText('Slide Display Title')).toHaveValue('Draft club title');
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('handles toggle-tier conflict without success or automatic duplicate creation', async () => {
    const { fetcher, resolve } = setup();
    await userEvent.click(screen.getAllByRole('switch')[0]);
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    await act(async () => resolve(conflict()));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Failed to update status'));
    expect(toast.success).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
