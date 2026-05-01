import { describe, test, expect } from "vitest";
import { parseMapsLink, buildMapsSearchUrl, buildMapsCoordUrl } from "./maps-link";

describe("parseMapsLink", () => {
  test("null / empty / whitespace → null", () => {
    expect(parseMapsLink(null)).toBeNull();
    expect(parseMapsLink(undefined)).toBeNull();
    expect(parseMapsLink("")).toBeNull();
    expect(parseMapsLink("   ")).toBeNull();
  });

  test("Maps URL with @lat,lng,zoom in path", () => {
    const link = "https://www.google.com/maps/place/Some+Place/@23.0225,72.5714,15z/data=!4m...";
    const r = parseMapsLink(link);
    expect(r).toEqual({ kind: "coords", lat: 23.0225, lng: 72.5714, raw: link });
  });

  test("Maps URL with negative coords (southern / western hemisphere)", () => {
    const link = "https://www.google.com/maps/place/SP/@-33.8688,-151.2093,12z";
    const r = parseMapsLink(link);
    expect(r).toMatchObject({ kind: "coords", lat: -33.8688, lng: -151.2093 });
  });

  test("?q=lat,lng query parameter", () => {
    const r = parseMapsLink("https://maps.google.com/?q=23.0225,72.5714");
    expect(r).toMatchObject({ kind: "coords", lat: 23.0225, lng: 72.5714 });
  });

  test("?ll=lat,lng query parameter (legacy format)", () => {
    const r = parseMapsLink("https://maps.google.com/maps?ll=28.5355,77.391&z=15");
    expect(r).toMatchObject({ kind: "coords", lat: 28.5355, lng: 77.391 });
  });

  test("bare coordinate string", () => {
    expect(parseMapsLink("23.0225, 72.5714")).toMatchObject({
      kind: "coords",
      lat: 23.0225,
      lng: 72.5714,
    });
    expect(parseMapsLink("23.0225,72.5714")).toMatchObject({
      kind: "coords",
      lat: 23.0225,
    });
  });

  test("Plus Code with area name", () => {
    const r = parseMapsLink("8Q9XCP6V+P9 Ahmedabad");
    expect(r).toMatchObject({ kind: "plus_code", code: "8Q9XCP6V+P9" });
  });

  test("Plus Code (compact form)", () => {
    const r = parseMapsLink("MQHM+8X");
    expect(r).toMatchObject({ kind: "plus_code", code: "MQHM+8X" });
  });

  test("short link (maps.app.goo.gl) — accepted as opaque url", () => {
    const link = "https://maps.app.goo.gl/abc123XYZ";
    const r = parseMapsLink(link);
    expect(r).toEqual({ kind: "url", raw: link });
  });

  test("any https URL that doesn't match coord patterns is kept as url", () => {
    const link = "https://example.com/somewhere";
    const r = parseMapsLink(link);
    expect(r).toEqual({ kind: "url", raw: link });
  });

  test("a phone number is NOT a coordinate", () => {
    expect(parseMapsLink("+91 98765 43210")).toBeNull();
  });

  test("rejects out-of-range coordinates (lat>90 or |lng|>180)", () => {
    expect(parseMapsLink("100.5,80.0")).toBeNull();
    expect(parseMapsLink("80.0,200.0")).toBeNull();
  });

  test("garbage string → null", () => {
    expect(parseMapsLink("hello world")).toBeNull();
  });
});

describe("buildMapsSearchUrl", () => {
  test("joins non-empty parts with comma + URL-encodes", () => {
    const url = buildMapsSearchUrl(["Flat 5", "Some Building", "", "Ahmedabad", "Gujarat"]);
    expect(url).toBe(
      "https://www.google.com/maps/search/?api=1&query=Flat%205%2C%20Some%20Building%2C%20Ahmedabad%2C%20Gujarat",
    );
  });

  test("falls back to plain Maps when nothing typed", () => {
    expect(buildMapsSearchUrl([null, undefined, "", "  "])).toBe("https://www.google.com/maps");
  });
});

describe("buildMapsCoordUrl", () => {
  test("formats coords to 6 decimal places", () => {
    expect(buildMapsCoordUrl(23.0225, 72.5714)).toBe(
      "https://www.google.com/maps?q=23.022500,72.571400",
    );
  });
});
