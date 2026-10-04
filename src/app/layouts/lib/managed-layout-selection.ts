import type {MasterLayoutDocument} from "@/lib/ppt/master-layout";
import {SLIDE_TEMPLATE_MAP} from "@/lib/ppt-slides";
import type {SlideTargetSelection} from "../components/SlideTargetDropdown";

type Slide = {slideKey:string;templateKey?:string|null;effectiveTemplateKey?:string|null};

export function managedLayoutCompatibleSlides<T extends Slide>(document:MasterLayoutDocument, slides:readonly T[]):T[] {
  return document.meta?.managedLayout
    ? slides.filter(slide => (slide.effectiveTemplateKey || slide.templateKey || SLIDE_TEMPLATE_MAP[slide.slideKey]) === document.templateKey)
    : [...slides];
}

/** Defaults only editor selection; publication still validates owned rows on the server. */
export function managedLayoutInitialSelection(document:MasterLayoutDocument, origin:{slide:Slide}|null|undefined, slides:readonly Slide[]):SlideTargetSelection|null {
  if (!document.meta?.managedLayout) return null;
  const compatible = managedLayoutCompatibleSlides(document, slides);
  const originating = origin && compatible.find(slide => slide.slideKey === origin.slide.slideKey);
  return {scope:"CUSTOM",selectedSlideKeys: originating ? [originating.slideKey] : compatible.map(slide=>slide.slideKey)};
}
