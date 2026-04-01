"use client";

import { useRef, useEffect, useCallback, useState } from "react";
import { MapPin } from "lucide-react";

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    google?: any;
  }
}

interface AddressData {
  line1?: string;
  line2?: string;
  area?: string;
  city?: string;
  state?: string;
  country?: string;
  lat?: number;
  lng?: number;
}

interface AddressFieldProps {
  label: string;
  value: AddressData;
  onChange: (address: AddressData) => void;
}

export function AddressField({ label, value, onChange }: AddressFieldProps) {
  const searchRef = useRef<HTMLInputElement>(null);
  const autocompleteRef = useRef<any>(null);
  const [hasPlaces, setHasPlaces] = useState(false);

  const handlePlaceSelect = useCallback(() => {
    const place = autocompleteRef.current?.getPlace();
    if (!place?.address_components) return;

    const get = (type: string) =>
      place.address_components?.find((c: any) => c.types.includes(type))
        ?.long_name ?? "";

    onChange({
      ...value,
      line1: `${get("street_number")} ${get("route")}`.trim(),
      area: get("sublocality_level_1") || get("sublocality") || get("neighborhood"),
      city: get("locality") || get("administrative_area_level_2"),
      state: get("administrative_area_level_1"),
      country: get("country"),
      lat: place.geometry?.location?.lat(),
      lng: place.geometry?.location?.lng(),
    });

    if (searchRef.current) searchRef.current.value = "";
  }, [value, onChange]);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      !window.google?.maps?.places ||
      !searchRef.current ||
      autocompleteRef.current
    )
      return;

    setHasPlaces(true);
    autocompleteRef.current = new window.google.maps.places.Autocomplete(
      searchRef.current,
      { types: ["geocode"] }
    );

    autocompleteRef.current.addListener("place_changed", handlePlaceSelect);
  }, [handlePlaceSelect]);

  function update(field: keyof AddressData, val: string) {
    onChange({ ...value, [field]: val });
  }

  const inputClass =
    "w-full rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#cc0000]/30 focus:border-[#cc0000]/50 transition-all";

  return (
    <fieldset className="border border-gray-200 rounded-xl p-4 space-y-3">
      <legend className="flex items-center gap-1.5 text-sm font-semibold text-gray-700 px-2">
        <MapPin className="w-4 h-4 text-[#cc0000]" />
        {label}
      </legend>

      {/* Google Places search */}
      {hasPlaces && (
        <div>
          <input
            ref={searchRef}
            type="text"
            placeholder="Search address..."
            className={inputClass}
          />
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <input
            type="text"
            placeholder="Address Line 1"
            value={value.line1 ?? ""}
            onChange={(e) => update("line1", e.target.value)}
            className={inputClass}
          />
          <p className="text-[11px] text-gray-400 mt-0.5 ml-1">
            Flat / Floor No., Building Name
          </p>
        </div>
        <div>
          <input
            type="text"
            placeholder="Address Line 2"
            value={value.line2 ?? ""}
            onChange={(e) => update("line2", e.target.value)}
            className={inputClass}
          />
          <p className="text-[11px] text-gray-400 mt-0.5 ml-1">
            Landmark, Street
          </p>
        </div>
        <input
          type="text"
          placeholder="Area / Locality"
          value={value.area ?? ""}
          onChange={(e) => update("area", e.target.value)}
          className={inputClass}
        />
        <input
          type="text"
          placeholder="City"
          value={value.city ?? ""}
          onChange={(e) => update("city", e.target.value)}
          className={inputClass}
        />
        <input
          type="text"
          placeholder="State"
          value={value.state ?? ""}
          onChange={(e) => update("state", e.target.value)}
          className={inputClass}
        />
        <input
          type="text"
          placeholder="Country"
          value={value.country ?? ""}
          onChange={(e) => update("country", e.target.value)}
          className={inputClass}
        />
      </div>
    </fieldset>
  );
}
