import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AddSlideDialog, type AddSlideDialogProps } from '../AddSlideDialog';
import { useCreateSlide } from '@/hooks/useSlideDefinitions';

beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  HTMLElement.prototype.scrollIntoView ??= () => {};
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

const clients: QueryClient[] = [];
afterEach(() => { clients.splice(0).forEach(client => client.clear()); vi.unstubAllGlobals(); });

function openDialog(afterCreate?: (data: Parameters<AddSlideDialogProps['onAdd']>[0]) => Promise<void>) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false }, queries: { retry: false } } });
  clients.push(client);
  const drafts: Parameters<AddSlideDialogProps['onAdd']>[0][] = [];
  function Host() {
    const [open, setOpen] = useState(true);
    const create = useCreateSlide('chapter');
    return <>
      <button onClick={() => setOpen(true)}>Reopen</button>
      <AddSlideDialog open={open} onClose={() => setOpen(false)} isPending={create.isPending} sections={['Opening', 'Closing']} onAdd={async data => {
        drafts.push(data);
        const { pendingUpload: _upload, ...payload } = data;
        void _upload;
        await create.mutateAsync(payload);
        await afterCreate?.(data);
      }} />
    </>;
  }
  render(<QueryClientProvider client={client}><Host /></QueryClientProvider>);
  return drafts;
}

function fill(option: RegExp = /Blank \/ Text/i) {
  fireEvent.click(screen.getByRole('button', { name: option }));
  fireEvent.change(screen.getByLabelText(/Slide Name/i), { target: { value: 'Draft name' } });
  fireEvent.change(screen.getByLabelText(/^Title$/i), { target: { value: 'Draft title' } });
}

const conflict = () => new Response(JSON.stringify({ code: 'SLIDE_CREATE_CONFLICT', error: 'Slides changed during creation. Keep your draft, reload slides and retry.' }), { status: 409 });

describe('create draft async lifecycle', () => {
  it.each([
    [/Blank \+ Image/i, /^Image$/i, 'art.png', 'image/png', /Full Slide/i, 'full_slide', 'false', 'image'],
    [/^Video/i, /Video File/i, 'clip.mp4', 'video/mp4', /Full Bleed/i, 'full_bleed', true, 'video_path'],
    [/PowerPoint Embed/i, /Presentation File/i, 'deck.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', null, null, null, 'pptx_path'],
  ] as const)('keeps typed fields, selected file and option state after 409 for %s; retries only explicitly', async (option, fileLabel, name, mime, toggle, configKey, configValue, fieldKey) => {
    const response = deferred<Response>();
    const fetcher = vi.fn().mockReturnValueOnce(response.promise).mockResolvedValueOnce(new Response(JSON.stringify({ data: { id: 'created' } }), { status: 201 }));
    vi.stubGlobal('fetch', fetcher);
    const drafts = openDialog();
    fill(option);
    await userEvent.click(screen.getByLabelText('Section'));
    await userEvent.click(screen.getByRole('option', { name: 'Closing' }));
    const file = new File(['asset bytes'], name, { type: mime });
    await userEvent.upload(screen.getByLabelText(fileLabel), file);
    if (toggle) fireEvent.click(screen.getByRole('switch', { name: toggle }));
    fireEvent.click(screen.getByRole('button', { name: /^Add Slide$/i }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    await act(async () => response.resolve(conflict()));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Keep your draft, reload slides and retry/i);
    expect(screen.getByLabelText(/Slide Name/i)).toHaveValue('Draft name');
    expect(screen.getByLabelText(/^Title$/i)).toHaveValue('Draft title');
    expect(screen.getByLabelText('Section')).toHaveTextContent('Closing');
    expect((screen.getByLabelText(fileLabel) as HTMLInputElement).files?.[0]).toBe(file);
    if (toggle) expect(screen.getByRole('switch', { name: toggle })).toHaveAttribute('aria-checked', configValue === true ? 'true' : 'false');
    expect(fetcher).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /^Add Slide$/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(drafts[1].pendingUpload?.file).toBe(file);
    expect(drafts[1].pendingUpload?.fieldKey).toBe(fieldKey);
    expect(drafts[1]).toMatchObject({ label: 'Draft name', section: 'Closing', config: { title: 'Draft title', ...(configKey ? { [configKey]: configValue } : {}) } });
  });

  it('allows one POST for same-tick double click and stays open until the entire callback completes', async () => {
    const response = deferred<Response>();
    const upload = deferred<void>();
    const fetcher = vi.fn(() => response.promise);
    vi.stubGlobal('fetch', fetcher);
    openDialog(() => upload.promise);
    fill();
    const add = screen.getByRole('button', { name: /^Add Slide$/i });
    act(() => { add.click(); add.click(); });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(add).toBeDisabled();
    await act(async () => response.resolve(new Response(JSON.stringify({ data: { id: 'new' } }), { status: 201 })));
    await waitFor(() => expect(add).toBeDisabled());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    act(() => add.click());
    expect(fetcher).toHaveBeenCalledTimes(1);
    await act(async () => upload.resolve());
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('retains text draft on rejected network request and sanitizes the error', async () => {
    const response = deferred<Response>();
    vi.stubGlobal('fetch', vi.fn(() => response.promise));
    openDialog();
    fill();
    fireEvent.change(screen.getByLabelText(/Body Text/i), { target: { value: 'Keep this body' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add Slide$/i }));
    await act(async () => response.reject(new Error('private network stack at internal-host')));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Failed to create slide/i);
    expect(screen.getByRole('alert')).not.toHaveTextContent(/private|internal-host/);
    expect(screen.getByLabelText(/Body Text/i)).toHaveValue('Keep this body');
    expect(screen.getByLabelText(/Slide Name/i)).toHaveValue('Draft name');
    expect(screen.getByRole('button', { name: /^Add Slide$/i })).toBeEnabled();
  });

  it('sanitizes a nonspecific callback rejection while retaining the form', async () => {
    const callback = deferred<void>();
    render(<AddSlideDialog open onClose={() => {}} onAdd={() => callback.promise} sections={['Opening']} isPending={false} />);
    fill();
    fireEvent.click(screen.getByRole('button', { name: /^Add Slide$/i }));
    await act(async () => callback.reject(new Error('SQL failed at private-path')));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Failed to create slide/i);
    expect(screen.getByRole('alert')).not.toHaveTextContent(/SQL|private-path/);
    expect(screen.getByLabelText(/^Title$/i)).toHaveValue('Draft title');
  });

  it.each(['Close', 'Escape'] as const)('preserves %s cancellation during pending and ignores late success after reopening', async how => {
    const response = deferred<Response>();
    const fetcher = vi.fn(() => response.promise);
    vi.stubGlobal('fetch', fetcher);
    openDialog();
    fill();
    fireEvent.click(screen.getByRole('button', { name: /^Add Slide$/i }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    if (how === 'Close') fireEvent.click(screen.getByRole('button', { name: /^Close$/i }));
    else fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape', code: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reopen' }));
    expect(screen.getByRole('heading', { name: 'Add a Slide' })).toBeInTheDocument();
    await act(async () => response.resolve(new Response(JSON.stringify({ data: { id: 'new' } }), { status: 201 })));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('keeps explicit Cancel and Back behavior before submission', () => {
    openDialog();
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'Add a Slide' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps synchronous callback compatibility and closes once that callback completes', () => {
    let completed = false;
    const onClose = vi.fn(() => expect(completed).toBe(true));
    render(<AddSlideDialog open onClose={onClose} onAdd={() => { completed = true; }} sections={['Opening']} isPending={false} />);
    fill();
    fireEvent.click(screen.getByRole('button', { name: /^Add Slide$/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
