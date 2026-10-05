import { statSync } from 'node:fs';
import { resolvePptAssetUrl } from './asset-paths';

/** Read local media only; a missing upload cannot produce an empty break. */
export function interludeAssetAvailable(asset: string): boolean {
  try { return statSync(resolvePptAssetUrl(asset)).isFile(); } catch { return false; }
}
