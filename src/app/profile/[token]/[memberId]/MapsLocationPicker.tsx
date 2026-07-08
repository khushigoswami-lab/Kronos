"use client";

/**
 * MapsLocationPicker
 *
 * Lightweight, no-API-key way for a member to pin their address on Google
 * Maps. Two affordances:
 *
 *   - "Open Google Maps" button → new tab pre-populated with whatever address
 *     parts the member has typed already.
 *   - Paste input → accepts any Maps URL, raw "lat,lng" pair, or Plus Code.
 *     We persist whatever was pasted verbatim and parse it for a friendly
 *     preview chip.
 *
 * Optional "Use my current location" button (residence only) calls
 * navigator.geolocation.getCurrentPosition and writes a Maps URL pinned at
 * the returned coords.
 *
 * Implementation notes:
 *   - No external HTTP requests (no shortlink expansion, no reverse-geocode).
 *   - Stored value is a plain string; parser is purely for display.
 *   - Touch targets ≥ 44px on mobile (CTA + paste field both meet this).
 */

import { useState } from "react";
import { MapPin, Link2, ExternalLink, X, CheckCircle2, Locate, AlertCircle, Copy } from "lucide-react";
import { parseMapsLink, buildMapsSearchUrl, buildMapsCoordUrl } from "@/lib/maps-link";

export interface MapsLocationPickerProps {
  /** Visible heading (e.g. "Pin office location"). */
  label?: string;
  /** Current value — whatever the member pasted, or "". Parent owns state. */
  value: string;
  onChange: (next: string) => void;
  /**
   * Address parts to seed the Google Maps search when the member clicks
   * "Open Google Maps". Pass them in priority order (most specific first).
   * Empty/undefined entries are silently filtered.
   */
  addressParts: Array<string | null | undefined>;
  /**
   * Show the optional "Use my current location" button. Default false —
   * only meaningful for residence (member's office is rarely where they're
   * sitting when filling the form).
   */
  showGeolocate?: boolean;
  /** Optional label override for the geolocate button (e.g. "I'm at home"). */
  geolocateLabel?: string;
}

type GeolocateState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string };

export function MapsLocationPicker({
  label = "Pin location on Google Maps",
  value,
  onChange,
  addressParts,
  showGeolocate = false,
  geolocateLabel = "Use my current location",
}: MapsLocationPickerProps) {
  const [geolocate, setGeolocate] = useState<GeolocateState>({ status: "idle" });

  const parsed = parseMapsLink(value);
  const searchUrl = buildMapsSearchUrl(addressParts);

  function handleClear() {
    onChange("");
  }

  function handleGeolocate() {
    if (!("geolocation" in navigator)) {
      setGeolocate({ status: "error", message: "Geolocation is not available in this browser." });
      return;
    }
    setGeolocate({ status: "loading" });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        onChange(buildMapsCoordUrl(latitude, longitude));
        setGeolocate({ status: "idle" });
      },
      (err) => {
        const message =
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied. Paste a link instead, or allow access in browser settings."
            : err.code === err.POSITION_UNAVAILABLE
              ? "Couldn't determine your location. Paste a link instead."
              : err.code === err.TIMEOUT
                ? "Location request timed out. Try again or paste a link."
                : "Couldn't get your location. Paste a link instead.";
        setGeolocate({ status: "error", message });
      },
      // 10s timeout, low-accuracy fast result is fine — they'll verify on Maps anyway.
      { timeout: 10_000, maximumAge: 60_000 },
    );
  }

  return (
    <div data-testid="maps-location-picker" className="rounded-xl border border-border bg-muted/40 p-3 sm:p-4">
      <div className="flex items-center gap-2 mb-2">
        <MapPin className="w-4 h-4 text-primary" aria-hidden="true" />
        <p className="text-sm font-medium text-foreground">{label}</p>
        <span className="ml-auto text-[10px] uppercase tracking-wider text-muted-foreground">
          Optional
        </span>
      </div>

      {/* Helper text above the buttons */}
      <p className="text-xs text-muted-foreground mb-2">
        In Maps → tap your pin → <span className="font-medium">Share</span> →{" "}
        <span className="font-medium">Copy link</span> → paste here.
      </p>

      {/* Action row: open-in-Maps + (optional) geolocate. */}
      <div className="flex flex-col sm:flex-row gap-2 mb-2">
        <a
          href={searchUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-1.5 px-3 h-11 sm:h-9 rounded-lg bg-card border border-border text-sm font-medium text-foreground hover:bg-muted hover:border-primary/30 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer"
        >
          <ExternalLink className="w-4 h-4" aria-hidden="true" />
          Open Google Maps
        </a>
        {showGeolocate && (
          <button
            type="button"
            onClick={handleGeolocate}
            disabled={geolocate.status === "loading"}
            className="inline-flex items-center justify-center gap-1.5 px-3 h-11 sm:h-9 rounded-lg bg-card border border-border text-sm font-medium text-foreground hover:bg-muted hover:border-primary/30 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            <Locate
              className={`w-4 h-4 ${geolocate.status === "loading" ? "animate-pulse" : ""}`}
              aria-hidden="true"
            />
            {geolocate.status === "loading" ? "Locating…" : geolocateLabel}
          </button>
        )}
      </div>

      {/* Paste input. */}
      <label className="sr-only" htmlFor="maps-link-input">
        Paste a Google Maps link, coordinates, or Plus Code
      </label>
      <div className="relative">
        <Link2
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          id="maps-link-input"
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Paste Maps link, coordinates, or Plus Code"
          className="w-full pl-9 pr-9 h-11 sm:h-10 rounded-lg bg-card border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/30 focus:border-primary/50 transition-all"
        />
        {value && (
          <button
            type="button"
            onClick={handleClear}
            title="Clear"
            aria-label="Clear pinned location"
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-full text-muted-foreground hover:text-foreground hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Helper line: instruction OR parsed-value chip OR error. */}
      <div className="mt-2 min-h-[20px]">
        {geolocate.status === "error" ? (
          <p className="text-xs text-status-error-text bg-status-error rounded-md px-2 py-1 flex items-start gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 mt-px shrink-0" aria-hidden="true" />
            {geolocate.message}
          </p>
        ) : parsed && parsed.kind === "coords" ? (
          <PreviewChip
            icon={<CheckCircle2 className="w-3.5 h-3.5 text-status-success-text" aria-hidden="true" />}
            label={`Pinned at ${parsed.lat.toFixed(4)}°, ${parsed.lng.toFixed(4)}°`}
            href={buildMapsCoordUrl(parsed.lat, parsed.lng)}
            copyValue={`${parsed.lat.toFixed(6)}, ${parsed.lng.toFixed(6)}`}
          />
        ) : parsed && parsed.kind === "plus_code" ? (
          <PreviewChip
            icon={<CheckCircle2 className="w-3.5 h-3.5 text-status-success-text" aria-hidden="true" />}
            label={`Plus Code: ${parsed.code}`}
            href={`https://plus.codes/${encodeURIComponent(parsed.code)}`}
            copyValue={parsed.code}
          />
        ) : parsed && parsed.kind === "url" ? (
          <PreviewChip
            icon={<CheckCircle2 className="w-3.5 h-3.5 text-status-success-text" aria-hidden="true" />}
            label="Link saved"
            href={parsed.raw}
          />
        ) : null}
      </div>
    </div>
  );
}

interface PreviewChipProps {
  icon: React.ReactNode;
  label: string;
  href: string;
  copyValue?: string;
}

function PreviewChip({ icon, label, href, copyValue }: PreviewChipProps) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    if (!copyValue) return;
    navigator.clipboard?.writeText(copyValue).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      },
      () => {
        /* clipboard blocked — non-fatal, user still has the link */
      },
    );
  }

  return (
    <div className="inline-flex items-center gap-2 text-xs text-foreground bg-status-success/15 border border-status-success/25 rounded-full pl-2 pr-1 py-0.5">
      {icon}
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="hover:underline"
      >
        {label}
      </a>
      {copyValue && (
        <button
          type="button"
          onClick={handleCopy}
          title={copied ? "Copied" : "Copy"}
          aria-label="Copy coordinates"
          className="p-1 rounded-full text-muted-foreground hover:text-foreground hover:bg-card transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring/40 cursor-pointer"
        >
          <Copy className="w-3 h-3" aria-hidden="true" />
        </button>
      )}
      {copied && <span className="text-[10px] text-status-success-text pr-1">Copied</span>}
    </div>
  );
}
