import { createSchemasCache as _createSchemasCache } from "./slide-schemas-cache.mjs";

export interface SchemasCache {
  get(): Promise<unknown>;
  reset(): void;
}

export interface CreateSchemasCacheOptions {
  fetcher: () => Promise<{ ok: boolean; status?: number; json: () => Promise<unknown> }>;
  ttlMs: number;
  now?: () => number;
}

export function createSchemasCache(opts: CreateSchemasCacheOptions): SchemasCache {
  return _createSchemasCache(opts) as SchemasCache;
}
