"use client";

import { useRef, useState } from "react";
import { Upload, Trash2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useChapterAssets, type ChapterAsset } from "../lib/assets-context";

export function UploadsPanel({
  chapterId,
  onPick,
}: {
  chapterId: string | null;
  onPick: (assetId: string, url?: string) => void;
}) {
  const { assets, loading, upsert, deleteAsset } = useChapterAssets();
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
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
      toast.success(`"${file.name}" uploaded successfully`);
    } catch {
      setUploadError(true);
      toast.error("Failed to upload image");
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (e: React.MouseEvent, assetId: string, assetName: string) => {
    e.stopPropagation();
    e.preventDefault();
    if (deletingId) return;

    setDeletingId(assetId);
    try {
      await deleteAsset(assetId);
      toast.success(`"${assetName}" deleted`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete image");
    } finally {
      setDeletingId(null);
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
          borderRadius: 6,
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
          {assets.map((asset) => {
            const isDeleting = deletingId === asset.id;

            return (
              <div
                key={asset.id}
                onClick={() => onPick(asset.id, asset.url)}
                title={`Click to insert "${asset.originalName}"`}
                className="group relative flex flex-col cursor-pointer transition-all hover:ring-2 hover:ring-blue-500"
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: 6,
                  overflow: "hidden",
                  background: "var(--raised)",
                  padding: 0,
                  opacity: isDeleting ? 0.4 : 1,
                }}
              >
                {/* Delete Button (Always Visible) */}
                <button
                  type="button"
                  title={`Delete "${asset.originalName}"`}
                  disabled={isDeleting}
                  onClick={(e) => handleDelete(e, asset.id, asset.originalName)}
                  style={{
                    position: "absolute",
                    top: 6,
                    right: 6,
                    zIndex: 10,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: 22,
                    height: 22,
                    borderRadius: 4,
                    background: "rgba(220, 38, 38, 0.9)",
                    color: "#FFFFFF",
                    border: "none",
                    cursor: "pointer",
                    boxShadow: "0 2px 4px rgba(0,0,0,0.25)",
                  }}
                >
                  {isDeleting ? <Loader2 size={11} className="animate-spin" /> : <Trash2 size={11} />}
                </button>

                <img
                  src={asset.url}
                  alt={asset.originalName}
                  style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "contain", background: "var(--panel)" }}
                />
                <span
                  style={{
                    fontSize: 10,
                    color: "var(--text-muted)",
                    padding: "4px 6px",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    borderTop: "1px solid var(--border)",
                  }}
                >
                  {asset.originalName}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
