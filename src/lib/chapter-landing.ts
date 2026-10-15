type ChapterIdentity = { status: string };

export function chooseChapterLanding<T extends ChapterIdentity>(last: T | null, first: T | null): T | null {
  if (last?.status === "ACTIVE") return last;
  return first?.status === "ACTIVE" ? first : null;
}

export function chapterRedirectPath(pathname: string, sourceSlug: string, targetSlug: string, query: string): string | null {
  const safeSlug = /^[a-z0-9][a-z0-9-]*$/i;
  if (!safeSlug.test(sourceSlug) || !safeSlug.test(targetSlug)) return null;
  const prefix = `/${sourceSlug}`;
  if (pathname !== prefix && !pathname.startsWith(prefix + "/")) return null;
  if (/[\\?#\u0000-\u001f\u007f]/.test(pathname)) return null;
  try {
    if (pathname.split("/").some((part) => {
      const decoded = decodeURIComponent(part);
      // Reject ambiguous separators and nested encodings before replacing the
      // slug. A downstream URL/router must not reinterpret the retained suffix.
      return decoded === "." || decoded === ".." ||
        /[/\\\u0000-\u001f\u007f]/.test(decoded) || /%[0-9a-f]{2}/i.test(decoded);
    })) return null;
  } catch {
    return null;
  }
  const suffix = pathname.slice(prefix.length);
  const search = query ? `?${new URLSearchParams(query).toString()}` : "";
  return `/${targetSlug}${suffix}${search}`;
}
