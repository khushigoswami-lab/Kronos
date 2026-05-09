import {
  IMAGE_MIMES as _IMAGE_MIMES,
  VIDEO_MIMES as _VIDEO_MIMES,
  PPTX_MIMES as _PPTX_MIMES,
  IMAGE_MAX_BYTES as _IMAGE_MAX_BYTES,
  VIDEO_MAX_BYTES as _VIDEO_MAX_BYTES,
  PPTX_MAX_BYTES as _PPTX_MAX_BYTES,
  COMPRESS_WARN_THRESHOLD_BYTES as _COMPRESS_WARN_THRESHOLD_BYTES,
  FIELD_KEY_PATTERN as _FIELD_KEY_PATTERN,
  PATH_SEGMENT_PATTERN as _PATH_SEGMENT_PATTERN,
  validateUpload as _validateUpload,
  validateUploadBytes as _validateUploadBytes,
  buildFilename as _buildFilename,
  isSafePathSegment as _isSafePathSegment,
  shouldTranscodeUpload as _shouldTranscodeUpload,
  shouldCompressUpload as _shouldCompressUpload,
} from "./slide-content-upload.mjs";

export const IMAGE_MIMES: readonly string[] = _IMAGE_MIMES;
export const VIDEO_MIMES: readonly string[] = _VIDEO_MIMES;
export const PPTX_MIMES: readonly string[] = _PPTX_MIMES;
export const IMAGE_MAX_BYTES: number = _IMAGE_MAX_BYTES;
export const VIDEO_MAX_BYTES: number = _VIDEO_MAX_BYTES;
export const PPTX_MAX_BYTES: number = _PPTX_MAX_BYTES;
export const COMPRESS_WARN_THRESHOLD_BYTES: number = _COMPRESS_WARN_THRESHOLD_BYTES;
export const FIELD_KEY_PATTERN: RegExp = _FIELD_KEY_PATTERN;
export const PATH_SEGMENT_PATTERN: RegExp = _PATH_SEGMENT_PATTERN;

export function isSafePathSegment(s: unknown): boolean {
  return _isSafePathSegment(s) as boolean;
}

export type UploadCategory = "image" | "video" | "pptx";

export interface ValidateUploadInput {
  mime?: string;
  size?: number;
  fileName?: string;
  fieldKey?: string;
}

export type ValidateUploadResult =
  | { ok: true; category: UploadCategory; maxBytes: number; ext: string }
  | { ok: false; status: 400 | 413 | 415; error: string };

export function validateUpload(input: ValidateUploadInput): ValidateUploadResult {
  return _validateUpload(input) as ValidateUploadResult;
}

export type ValidateUploadBytesResult =
  | { ok: true }
  | { ok: false; status: 415; error: string };

export function validateUploadBytes(
  bytes: Buffer | Uint8Array | null,
  category: UploadCategory | string,
): ValidateUploadBytesResult {
  return _validateUploadBytes(bytes, category) as ValidateUploadBytesResult;
}

export interface BuildFilenameInput {
  fieldKey: string;
  ext: string;
  uuid: string;
}

export function buildFilename(input: BuildFilenameInput): string {
  return _buildFilename(input) as string;
}

export function shouldTranscodeUpload(category: UploadCategory): boolean {
  return _shouldTranscodeUpload(category) as boolean;
}

export function shouldCompressUpload(category: UploadCategory): boolean {
  return _shouldCompressUpload(category) as boolean;
}
