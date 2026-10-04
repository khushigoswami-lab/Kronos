export type SlideManagerOrigin = {
  chapterId: string;
  slideId: string;
  slideKey: string;
  layoutId: string;
};

type SearchParamValue = string | string[] | undefined;

export type SlideManagerOriginSlide = {
  id: string;
  chapterId: string;
  slideKey: string;
};

export type ResolvedSlideManagerOrigin<TSlide extends SlideManagerOriginSlide> = {
  origin: SlideManagerOrigin;
  slide: TSlide;
  returnHref: string;
  isActiveLayout: boolean;
};

export function buildSlideManagerLayoutHref(origin: SlideManagerOrigin): string {
  const params = new URLSearchParams();
  params.set("chapterId", origin.chapterId);
  params.set("slideId", origin.slideId);
  params.set("slideKey", origin.slideKey);
  params.set("layoutId", origin.layoutId);
  return `/layouts?${params.toString()}`;
}

function readSingleParam(
  searchParams: Record<string, SearchParamValue> | undefined,
  key: keyof SlideManagerOrigin,
): string | null {
  const value = searchParams?.[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function parseSlideManagerOrigin(
  searchParams: Record<string, SearchParamValue> | undefined,
): SlideManagerOrigin | null {
  const chapterId = readSingleParam(searchParams, "chapterId");
  const slideId = readSingleParam(searchParams, "slideId");
  const slideKey = readSingleParam(searchParams, "slideKey");
  const layoutId = readSingleParam(searchParams, "layoutId");
  return chapterId && slideId && slideKey && layoutId
    ? { chapterId, slideId, slideKey, layoutId }
    : null;
}

export function resolveSlideManagerOrigin<TSlide extends SlideManagerOriginSlide>({
  origin,
  currentChapterId,
  currentChapterSlug,
  slides,
  layoutIds,
  activeLayoutId,
}: {
  origin: SlideManagerOrigin | null | undefined;
  currentChapterId: string | null | undefined;
  currentChapterSlug: string | null | undefined;
  slides: readonly TSlide[];
  layoutIds: readonly string[];
  activeLayoutId: string | null | undefined;
}): ResolvedSlideManagerOrigin<TSlide> | null {
  if (!origin || !currentChapterId || !currentChapterSlug) return null;
  if (origin.chapterId !== currentChapterId || !layoutIds.includes(origin.layoutId)) return null;

  const slide = slides.find(
    (candidate) =>
      candidate.chapterId === currentChapterId &&
      candidate.id === origin.slideId &&
      candidate.slideKey === origin.slideKey,
  );
  if (!slide) return null;

  return {
    origin,
    slide,
    returnHref: `/${encodeURIComponent(currentChapterSlug)}/slide-manager#slide-${encodeURIComponent(slide.slideKey)}`,
    isActiveLayout: activeLayoutId === origin.layoutId,
  };
}

export function initialSlideManagerTargetSelection(
  origin: ResolvedSlideManagerOrigin<SlideManagerOriginSlide> | null | undefined,
): { scope: "CUSTOM"; selectedSlideKeys: string[] } | null {
  if (!origin?.isActiveLayout) return null;
  return { scope: "CUSTOM", selectedSlideKeys: [origin.slide.slideKey] };
}
