import { NextResponse } from "next/server";
import { z } from "zod";
import { ThemeAssetNotFoundError, ThemeLayoutOverrideError } from "./theme-presets";

/** Thrown by the preset routes for a preset that does not exist in the chapter (404). */
export class ThemePresetNotFoundError extends Error {}
/** Thrown for a state conflict: stale expectedUpdatedAt, duplicate name, deleting the active preset (409). */
export class ThemePresetConflictError extends Error {}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002";
}

/** Maps the errors shared by the theme / theme-preset routes to their HTTP responses; null = not ours. */
export function themeErrorResponse(error: unknown): NextResponse | null {
  if (error instanceof z.ZodError) {
    return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
  }
  if (error instanceof ThemeLayoutOverrideError) {
    return NextResponse.json({ error: "Layout override target must be a live master layout of this chapter" }, { status: 400 });
  }
  if (error instanceof ThemeAssetNotFoundError) {
    return NextResponse.json({ error: "Theme asset not found" }, { status: 404 });
  }
  if (error instanceof ThemePresetNotFoundError) {
    return NextResponse.json({ error: "Theme preset not found" }, { status: 404 });
  }
  if (error instanceof ThemePresetConflictError) {
    return NextResponse.json({ error: error.message }, { status: 409 });
  }
  if (isUniqueViolation(error)) {
    return NextResponse.json({ error: "A theme preset with this name already exists" }, { status: 409 });
  }
  return null;
}
