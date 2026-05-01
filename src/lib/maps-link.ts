/**
 * Best-effort parser for Google Maps links and coordinate strings.
 *
 * The form accepts whatever the member pastes — we never block submission on
 * a parse failure. Successful parses get a friendly preview chip; everything
 * else just shows "Link saved" with the truncated URL.
 *
 * Supported inputs:
 *   - Maps URLs containing "@lat,lng,zoom" — `/maps/place/.../@28.5355,77.39,15z`
 *   - Maps URLs with `?q=lat,lng` or `?ll=lat,lng` query params
 *   - Raw coordinate strings — "28.5355, 77.391" or "28.5355,77.391"
 *   - Plus Codes (Open Location Code) — "8Q9XCP6V+P9 Ahmedabad" or compact "MQHM+8X"
 *
 * NOT supported (we still accept the URL, just no parsed preview):
 *   - Shortened links — `https://maps.app.goo.gl/xxx` (would need a fetch we
 *     deliberately don't make; admin clicks the link to verify)
 */

export type ParsedMapsLink =
  | { kind: "coords"; lat: number; lng: number; raw: string }
  | { kind: "plus_code"; code: string; raw: string }
  | { kind: "url"; raw: string }
  | null;

const COORD_PAIR = /(-?\d{1,3}\.\d{2,})\s*,\s*(-?\d{1,3}\.\d{2,})/;
// A Plus Code is 8 chars + optional area name. "8Q9XCP6V+P9" / "MQHM+8X".
// Valid Plus Code chars: 23456789CFGHJMPQRVWX
const PLUS_CODE_BARE = /\b[23456789CFGHJMPQRVWX]{2,8}\+[23456789CFGHJMPQRVWX]{2,3}\b/i;

export function parseMapsLink(input: string | null | undefined): ParsedMapsLink {
  if (!input) return null;
  const raw = input.trim();
  if (!raw) return null;

  // 1. Maps URL with @lat,lng,zoom in the path.
  const atMatch = raw.match(/@(-?\d{1,3}\.\d{2,}),\s*(-?\d{1,3}\.\d{2,}),\s*\d+(?:\.\d+)?z/);
  if (atMatch) {
    const lat = parseFloat(atMatch[1]);
    const lng = parseFloat(atMatch[2]);
    if (isValidCoord(lat, lng)) return { kind: "coords", lat, lng, raw };
  }

  // 2. Query params q= or ll= or query=. Plain string scan, no URL() because
  //    a partially-pasted link or a short link won't always parse as a URL.
  const qMatch = raw.match(/[?&](?:q|ll|query|destination)=(-?\d{1,3}\.\d{2,}),\s*(-?\d{1,3}\.\d{2,})/);
  if (qMatch) {
    const lat = parseFloat(qMatch[1]);
    const lng = parseFloat(qMatch[2]);
    if (isValidCoord(lat, lng)) return { kind: "coords", lat, lng, raw };
  }

  // 3. Plus Code anywhere in the string (with or without area name).
  const plusMatch = raw.match(PLUS_CODE_BARE);
  if (plusMatch && !isHttpish(raw)) {
    return { kind: "plus_code", code: plusMatch[0].toUpperCase(), raw };
  }
  // Plus code inside a URL too (Maps shows them in the search bar).
  if (plusMatch && isHttpish(raw)) {
    return { kind: "plus_code", code: plusMatch[0].toUpperCase(), raw };
  }

  // 4. Bare coordinate pair (must be the whole input, otherwise we'd false-
  //    match phone numbers or version strings).
  const bareMatch = raw.match(/^(-?\d{1,3}\.\d{2,})\s*,\s*(-?\d{1,3}\.\d{2,})$/);
  if (bareMatch) {
    const lat = parseFloat(bareMatch[1]);
    const lng = parseFloat(bareMatch[2]);
    if (isValidCoord(lat, lng)) return { kind: "coords", lat, lng, raw };
  }

  // 5. Anything else — if it looks like a URL, accept as opaque link.
  if (isHttpish(raw)) return { kind: "url", raw };

  // 6. As a final coord-pair sweep (e.g. coords inside an unrecognised URL).
  const looseMatch = raw.match(COORD_PAIR);
  if (looseMatch) {
    const lat = parseFloat(looseMatch[1]);
    const lng = parseFloat(looseMatch[2]);
    if (isValidCoord(lat, lng)) return { kind: "coords", lat, lng, raw };
  }

  return null;
}

/**
 * Build a Google Maps search URL pre-populated with whatever address parts
 * the member has already typed. Used by the "Open Google Maps" button so
 * the new tab lands on a useful starting point instead of a blank world map.
 */
export function buildMapsSearchUrl(parts: Array<string | null | undefined>): string {
  const query = parts
    .map((p) => (p ?? "").trim())
    .filter(Boolean)
    .join(", ");
  const base = "https://www.google.com/maps/search/?api=1";
  return query ? `${base}&query=${encodeURIComponent(query)}` : "https://www.google.com/maps";
}

/**
 * Build a Maps URL pinned at a coordinate — used by the geolocation button
 * so the member can verify "yes, that pin matches my flat" before saving.
 */
export function buildMapsCoordUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

function isValidCoord(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

function isHttpish(s: string): boolean {
  return /^https?:\/\//i.test(s);
}
