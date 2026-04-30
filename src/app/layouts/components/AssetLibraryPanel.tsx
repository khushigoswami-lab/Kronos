"use client";

import { useRef, useState } from "react";
import { Upload, Image as ImageIcon } from "lucide-react";
import { useChapterAssets, type ChapterAsset } from "../lib/assets-context";

// Asset library section in the left rail. Three responsibilities:
// 1. Upload PNG/JPG via file picker (drag-drop also supported on the panel).
// 2. Show every uploaded asset as a thumbnail grid.
// 3. Click thumbnail → stage the assetId for canvas insertion (parent
//    handles the actual element creation via the pending-asset flow).

const ALLOWED_TYPES = "image/png,image/jpeg";

export function AssetLibraryPanel({
  onInsertAsset,
}: {
  onInsertAsset: (assetId: string) => void;
}) {
  const { assets, loading, error, upsert } = useChapterAssets();
  const [busy, setBusy] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const uploadFiles = async (files: FileList | File[]) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    setUploadError(null);
    try {
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch("/api/uploads/layout-asset", {
          method: "POST",
          body: fd,
          credentials: "include",
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error ?? `HTTP ${res.status}`);
        }
        const data = (await res.json()) as { asset: ChapterAsset };
        upsert(data.asset);
      }
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer.files.length > 0) await uploadFiles(e.dataTransfer.files);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onDrop={onDrop}
    >
      <UploadButton
        busy={busy}
        onClick={() => inputRef.current?.click()}
      />
      <input
        ref={inputRef}
        type="file"
        accept={ALLOWED_TYPES}
        multiple
        style={{ display: "none" }}
        onChange={(e) => {
          if (e.target.files) void uploadFiles(e.target.files);
        }}
      />

      {uploadError ? (
        <div
          style={{
            margin: "8px 0",
            padding: "6px 8px",
            background: "rgba(239, 68, 68, 0.1)",
            color: "var(--danger)",
            borderRadius: 3,
            fontSize: 11,
          }}
        >
          {uploadError}
        </div>
      ) : null}

      {loading ? (
        <Empty>Loading assets…</Empty>
      ) : error ? (
        <Empty>Failed to load: {error}</Empty>
      ) : assets.length === 0 ? (
        <Empty>
          <ImageIcon size={20} style={{ opacity: 0.4, marginBottom: 6 }} />
          <div>No assets yet.</div>
          <div style={{ marginTop: 4, opacity: 0.7 }}>
            Upload PNG / JPG (max 10 MB). Drag here or click upload.
          </div>
        </Empty>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2, 1fr)",
            gap: 6,
            marginTop: 8,
          }}
        >
          {assets.map((a) => (
            <AssetThumbnail
              key={a.id}
              asset={a}
              onClick={() => onInsertAsset(a.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function UploadButton({ busy, onClick }: { busy: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        width: "100%",
        height: 32,
        padding: "0 8px",
        background: busy ? "var(--raised)" : "var(--selection)",
        color: busy ? "var(--text-secondary)" : "#FFFFFF",
        border: "1px solid",
        borderColor: busy ? "var(--border)" : "var(--selection)",
        borderRadius: 4,
        fontSize: 12,
        fontWeight: 600,
        cursor: busy ? "wait" : "pointer",
        fontFamily: "inherit",
        transition: "background-color 150ms",
      }}
    >
      <Upload size={14} />
      {busy ? "Uploading…" : "Upload PNG / JPG"}
    </button>
  );
}

function AssetThumbnail({
  asset,
  onClick,
}: {
  asset: ChapterAsset;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={`${asset.originalName} · ${asset.width}×${asset.height} · click to insert on canvas`}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 4,
        padding: 4,
        background: "var(--raised)",
        border: "1px solid var(--border)",
        borderRadius: 3,
        cursor: "pointer",
        textAlign: "left",
        color: "inherit",
        fontFamily: "inherit",
        transition: "border-color 150ms, background-color 150ms",
      }}
      onMouseEnter={(e) => (e.currentTarget.style.borderColor = "var(--selection)")}
      onMouseLeave={(e) => (e.currentTarget.style.borderColor = "var(--border)")}
    >
      <div
        style={{
          aspectRatio: `${Math.max(1, asset.width)} / ${Math.max(1, asset.height)}`,
          width: "100%",
          background: "#FFFFFF",
          borderRadius: 2,
          backgroundImage: `url(${asset.url})`,
          backgroundSize: "contain",
          backgroundRepeat: "no-repeat",
          backgroundPosition: "center",
          maxHeight: 80,
        }}
      />
      <div
        style={{
          fontSize: 10,
          color: "var(--text-secondary)",
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {asset.originalName}
      </div>
    </button>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        marginTop: 8,
        padding: "16px 8px",
        textAlign: "center",
        fontSize: 11,
        color: "var(--text-muted)",
        background: "var(--raised)",
        border: "1px dashed var(--border)",
        borderRadius: 3,
      }}
    >
      {children}
    </div>
  );
}
