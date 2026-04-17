// Pure caching helper for the /slide-schemas proxy. No I/O or framework deps.
// Inject `fetcher` (Response-like) and `now` (for tests) so this is fully testable.

export function createSchemasCache({ fetcher, ttlMs, now = () => Date.now() }) {
  let cached = null;
  let cachedAt = 0;

  async function get() {
    if (cached !== null && now() - cachedAt < ttlMs) {
      return cached;
    }
    let res;
    try {
      res = await fetcher();
    } catch {
      throw new Error("upstream_unreachable");
    }
    if (!res || !res.ok) {
      throw new Error("upstream_error");
    }
    const data = await res.json();
    cached = data;
    cachedAt = now();
    return data;
  }

  function reset() {
    cached = null;
    cachedAt = 0;
  }

  return { get, reset };
}
