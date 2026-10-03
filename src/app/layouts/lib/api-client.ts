// Typed wrappers around the /api/master-layout endpoints. Centralized so
// the editor never sprinkles fetch + JSON.stringify + error-shape handling.

import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";
import type { TemplateKey } from "@/lib/ppt/template-slots";

export type LayoutListEntry = {
  id: string;
  chapterId: string;
  name: string;
  description: string | null;
  thumbnailUrl: string | null;
  schemaVersion: number;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
  /** Present on list responses; optional for older full-layout endpoints. */
  templateKey?: TemplateKey | null;
};

export type LayoutFull = LayoutListEntry & {
  document: MasterLayoutDocument;
};

export type ListResponse = {
  layouts: LayoutListEntry[];
  needsBootstrap: boolean;
};

export type ApiError = {
  status: number;
  message: string;
  code?: "STALE" | "DUPLICATE" | "VALIDATION" | "FORBIDDEN" | "OTHER";
  current?: LayoutFull;
  details?: unknown;
};

type ReadOptions = { signal?: AbortSignal };

async function parseError(res: Response): Promise<ApiError> {
  let body: { error?: string; current?: LayoutFull; details?: unknown } = {};
  try {
    body = await res.json();
  } catch {
    // ignore
  }
  let code: ApiError["code"] = "OTHER";
  if (res.status === 409 && body.current) code = "STALE";
  else if (res.status === 409) code = "DUPLICATE";
  else if (res.status === 400) code = "VALIDATION";
  else if (res.status === 403) code = "FORBIDDEN";
  return {
    status: res.status,
    message: body.error ?? `HTTP ${res.status}`,
    code,
    current: body.current,
    details: body.details,
  };
}

export async function listLayouts(chapterId: string, options?: ReadOptions): Promise<ListResponse> {
  const url = `/api/master-layout?chapterId=${encodeURIComponent(chapterId)}`;
  const res = await fetch(url, {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
    signal: options?.signal,
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as ListResponse;
}

export async function bootstrapLayouts(chapterId: string): Promise<{
  created: number;
  skipped: number;
  layouts: LayoutListEntry[];
}> {
  const url = `/api/master-layout/bootstrap?chapterId=${encodeURIComponent(chapterId)}`;
  const res = await fetch(url, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({}),
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as {
    created: number;
    skipped: number;
    layouts: LayoutListEntry[];
  };
}

export async function getLayout(id: string, chapterId: string, options?: ReadOptions): Promise<LayoutFull> {
  const res = await fetch(`/api/master-layout/${id}?chapterId=${encodeURIComponent(chapterId)}`, {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
    signal: options?.signal,
  });
  if (!res.ok) throw await parseError(res);
  const body = (await res.json()) as { layout: LayoutFull };
  return body.layout;
}

export async function createLayout(
  input: {
    name: string;
    description?: string;
    templateKey?: TemplateKey;
    document?: MasterLayoutDocument;
  },
  chapterId: string,
): Promise<LayoutFull> {
  const url = `/api/master-layout?chapterId=${encodeURIComponent(chapterId)}`;
  const res = await fetch(url, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw await parseError(res);
  const body = (await res.json()) as { layout: LayoutFull };
  return body.layout;
}

export async function patchLayout(
  id: string,
  input: {
    name?: string;
    description?: string;
    document?: MasterLayoutDocument;
    isArchived?: boolean;
    expectedUpdatedAt?: string;
  },
  chapterId: string,
): Promise<LayoutFull> {
  const res = await fetch(`/api/master-layout/${id}?chapterId=${encodeURIComponent(chapterId)}`, {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw await parseError(res);
  const body = (await res.json()) as { layout: LayoutFull };
  return body.layout;
}

// Clones a starter theme (see src/lib/ppt/starter-themes.ts) into a
// brand-new MasterLayout owned by `chapterId`. Unlike the other wrappers
// above, this hits a chapter-scoped route rather than /api/master-layout —
// the endpoint needs an explicit chapterId in the URL since it can be
// invoked from the empty-state gallery before any layout (and thus any
// SUPER_ADMIN chapter-switch context) exists yet.
export async function createLayoutFromStarterTheme(
  chapterId: string,
  starterThemeKey: string,
): Promise<LayoutFull> {
  const res = await fetch(`/api/chapters/${chapterId}/master-layout/from-starter-theme`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ starterThemeKey }),
  });
  if (!res.ok) throw await parseError(res);
  const body = (await res.json()) as { layout: LayoutFull };
  return body.layout;
}

export async function deleteLayout(id: string, chapterId: string): Promise<LayoutFull> {
  const res = await fetch(`/api/master-layout/${id}?chapterId=${encodeURIComponent(chapterId)}`, {
    method: "DELETE",
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw await parseError(res);
  const body = (await res.json()) as { layout: LayoutFull };
  return body.layout;
}
