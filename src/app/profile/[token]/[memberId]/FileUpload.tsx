"use client";

import { useState, useRef } from "react";
import { Upload, X, Loader2, Image as ImageIcon, Film } from "lucide-react";

type FileCategory = "photo" | "logo" | "video" | "product";

interface FileUploadProps {
  token: string;
  memberId: string;
  category: FileCategory;
  index?: number;
  value: string;
  onChange: (url: string) => void;
  label?: string;
  hint?: string;
  accept?: string;
}

export function FileUpload({
  token,
  memberId,
  category,
  index,
  value,
  onChange,
  label,
  hint,
  accept,
}: FileUploadProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const defaultAccept = {
    photo: "image/jpeg,image/png,image/webp,image/svg+xml",
    logo: "image/jpeg,image/png,image/webp,image/svg+xml",
    video: "video/mp4,video/webm,video/quicktime",
    product: "image/jpeg,image/png,image/webp,image/gif",
  }[category];

  async function handleFile(file: File) {
    setError("");
    setLoading(true);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("memberId", memberId);
      formData.append("category", category);
      if (index !== undefined) formData.append("index", String(index));

      const res = await fetch(`/api/public/${token}/upload`, {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Upload failed");
      }

      const { url } = await res.json();
      onChange(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setLoading(false);
    }
  }

  function handleRemove() {
    onChange("");
    if (inputRef.current) inputRef.current.value = "";
  }

  const isVideo = category === "video";
  const hasValue = !!value;

  return (
    <div>
      {label && (
        <label className="block text-sm font-medium text-gray-700 mb-1.5">
          {label}
        </label>
      )}

      {hasValue ? (
        <div className="relative group rounded-xl overflow-hidden border border-gray-200 bg-gray-50">
          {isVideo ? (
            <div className="flex items-center gap-3 p-4">
              <Film className="w-8 h-8 text-[#cc0000]/60" />
              <span className="text-sm text-gray-600 truncate flex-1">
                Video uploaded
              </span>
            </div>
          ) : (
            <div className="relative aspect-[4/3] max-h-48">
              <img
                src={value}
                alt={label || "Upload"}
                className="w-full h-full object-contain"
              />
            </div>
          )}
          <button
            type="button"
            onClick={handleRemove}
            className="absolute top-2 right-2 p-1.5 rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors opacity-0 group-hover:opacity-100"
            title="Remove"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={loading}
          className="w-full rounded-xl border-2 border-dashed border-gray-300 hover:border-[#cc0000]/40 bg-white hover:bg-[#cc0000]/5 transition-all p-6 flex flex-col items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-wait"
        >
          {loading ? (
            <Loader2 className="w-8 h-8 text-[#cc0000] animate-spin" />
          ) : isVideo ? (
            <Film className="w-8 h-8 text-gray-400" />
          ) : (
            <ImageIcon className="w-8 h-8 text-gray-400" />
          )}
          <span className="text-sm text-gray-500">
            {loading ? "Uploading..." : "Click to upload"}
          </span>
          {hint && !loading && (
            <span className="text-xs text-gray-400">{hint}</span>
          )}
        </button>
      )}

      <input
        ref={inputRef}
        type="file"
        className="hidden"
        accept={accept || defaultAccept}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file);
        }}
      />

      {error && (
        <p className="mt-1.5 text-xs text-red-600">{error}</p>
      )}
    </div>
  );
}
