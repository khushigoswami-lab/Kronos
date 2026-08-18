"use client";

import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { useChapterAssets, type ChapterAsset } from "../lib/assets-context";

export function UploadsPanel({
  chapterId,
  onPick,
}: {
  chapterId: string | null;
  onPick: (assetId: string, url?: string) => void;
}) {
  const { assets, loading, upsert } = useChapterAssets();
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    setUploading(true);
    setUploadError(false);
    try {
      const form = new FormData();
      form.append("file", file);
      const qs = chapterId ? `?chapterId=${encodeURIComponent(chapterId)}` : "";
      const res = await fetch(`/api/uploads/layout-asset${qs}`, { method: "POST", body: form });
      if (!res.ok) throw new Error("Upload failed");
      const body = (await res.json()) as { asset: ChapterAsset };
      upsert(body.asset);
      onPick(body.asset.id, body.asset.url);
    } catch {
      setUploadError(true);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 4,
          width: "100%",
          padding: "16px 8px",
          marginBottom: 16,
          border: "1.5px dashed var(--border-strong)",
          borderRadius: 4,
          background: "var(--raised)",
          color: uploadError ? "var(--danger)" : "var(--text-muted)",
          fontFamily: "inherit",
          fontSize: 11,
          cursor: "pointer",
        }}
      >
        <Upload size={16} />
        {uploading ? "Uploading…" : uploadError ? "Upload failed — try again" : "Upload a new image"}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*,video/*,.svg,.ico,.png,.jpg,.jpeg,.webp,.gif,.avif,.mp4,.webm,.mov,.pptx,.ppt"
        style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
          e.target.value = "";
        }}
      />

      {loading ? (
        <p style={{ fontSize: 11, color: "var(--text-muted)" }}>Loading your uploaded images…</p>
      ) : assets.length === 0 ? (
        <p style={{ fontSize: 11, color: "var(--text-muted)" }}>
          Nothing uploaded yet for this chapter. Upload one above to insert it.
        </p>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 8,
          }}
        >
          {assets.map((asset) => (
            <button
              key={asset.id}
              type="button"
              onClick={() => onPick(asset.id, asset.url)}
              title={asset.originalName}
              style={{
                display: "flex",
                flexDirection: "column",
                border: "1px solid var(--border)",
                borderRadius: 4,
                overflow: "hidden",
                background: "var(--raised)",
                cursor: "pointer",
                padding: 0,
              }}
            >
              <img
                src={asset.url}
                alt={asset.originalName}
                style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "cover" }}
              />
              <span
                style={{
                  fontSize: 10,
                  color: "var(--text-muted)",
                  padding: "3px 5px",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {asset.originalName}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
