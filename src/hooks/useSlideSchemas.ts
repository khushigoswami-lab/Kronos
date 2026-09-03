"use client";

import { useQuery } from "@tanstack/react-query";

export interface SlideSchema {
  id: string;
  label: string;
  section: string;
  template: string;
  fields: Array<{
    key: string;
    label: string;
    type:
      | "text"
      | "textarea"
      | "number"
      | "video"
      | "photo"
      | "image"
      | "pptx"
      | "stat_list"
      | "person_list"
      | "visitor_list"
      | "slot_list"
      | "sponsor_videos"
      | "hidden";
    default?: string;
    placeholder?: string;
    count?: number;
  }>;
  multi: boolean;
  recurring_group: string | null;
}

export function useSlideSchemas() {
  return useQuery<{ data: SlideSchema[] }>({
    queryKey: ["slide-schemas"],
    queryFn: async () => {
      const r = await fetch("/api/ppt/slide-schemas");
      if (!r.ok) throw new Error("Failed to load slide schemas");
      return r.json();
    },
    staleTime: 5 * 60 * 1000, // matches server cache
  });
}

export function useSchemaForSlide(slideKey: string | null | undefined) {
  const q = useSlideSchemas();
  const baseKey = slideKey ? slideKey.split("__clone_")[0] : null;
  const schema = slideKey
    ? q.data?.data.find((s) => s.id === slideKey || (baseKey && s.id === baseKey)) ?? null
    : null;
  return { schema, isLoading: q.isLoading, error: q.error };
}
