import { masterLayoutDocumentSchema, type MasterLayoutDocument } from "./master-layout";
import {
  resolveManagedLayoutGeometry,
  type ManagedLayoutThemeGeometry,
} from "./managed-layout-geometry";
import { SLIDE_TEMPLATE_MAP } from "../ppt-slides";
import { isLayoutCompatible, TEMPLATE_KEYS, type TemplateKey } from "./template-slots";

export type ManagedLayoutPublicationScope =
  | "ALL"
  | "MEMBER_SLIDES"
  | "STATIC_SLIDES"
  | "CUSTOM";

/** The only slide fields needed to make a managed publication decision. */
export interface ManagedLayoutPublicationSlide {
  slideKey: string;
  slideType: string;
  templateKey: string | null;
}

/** RoleSlideMapping.slideId is the chapter-owned SlideDefinition.slideKey. */
export interface ManagedLayoutPublicationRoleMapping {
  slideId: string;
  templateKey: string | null;
}

export interface ManagedLayoutPublicationInput {
  document: unknown;
  scope: ManagedLayoutPublicationScope;
  selectedSlideKeys?: readonly string[];
  slides: readonly ManagedLayoutPublicationSlide[];
  roleMappings: readonly ManagedLayoutPublicationRoleMapping[];
  theme?: ManagedLayoutThemeGeometry;
}

export interface ManagedLayoutPublicationPlan {
  /** Only these exact, already-owned unarchived slide keys can be updated. */
  slideKeys: string[];
  /** The stored master document, never geometry-fitted or chrome-merged. */
  snapshot: MasterLayoutDocument;
  suppressChapterChrome: boolean;
}

export class ManagedLayoutPublicationError extends Error {
  constructor(readonly status: 400 | 404, message: string) {
    super(message);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Safe for the legacy global Apply route: it need only block opt-in documents. */
export function hasManagedLayoutMetadata(document: unknown): boolean {
  if (!isRecord(document) || !isRecord(document.meta)) return false;
  return Object.hasOwn(document.meta, "managedLayout")
    && document.meta.managedLayout !== null
    && document.meta.managedLayout !== undefined;
}

export function parseManagedLayoutDocument(document: unknown): MasterLayoutDocument | null {
  if (!hasManagedLayoutMetadata(document)) return null;
  const parsed = masterLayoutDocumentSchema.safeParse(document);
  if (!parsed.success || !parsed.data.meta?.managedLayout) {
    throw new ManagedLayoutPublicationError(
      400,
      "Managed layout document is invalid. Choose a compatible slide in Slide Manager.",
    );
  }
  if (!parsed.data.templateKey || !(TEMPLATE_KEYS as readonly string[]).includes(parsed.data.templateKey)) {
    throw new ManagedLayoutPublicationError(
      400,
      "Managed layouts must declare a registered renderer family before they can be published.",
    );
  }
  return parsed.data;
}

/**
 * The document stored as a slide's `appliedLayoutSnapshot` when a master is applied: a managed
 * (opt-in) document is the schema-validated base, anything else is the stored document as is.
 * The Apply route and `planManagedLayoutPublication` store exactly this; a theme layout override
 * renders the target master through it so both paths agree.
 */
export function buildAppliedLayoutSnapshot(document: unknown): MasterLayoutDocument {
  return parseManagedLayoutDocument(document) ?? (document as MasterLayoutDocument);
}

export function validateManagedLayoutGeometry(
  document: MasterLayoutDocument,
  theme?: ManagedLayoutThemeGeometry,
) {
  try {
    return resolveManagedLayoutGeometry(document, theme);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Managed layout geometry is invalid";
    throw new ManagedLayoutPublicationError(400, message);
  }
}

function effectiveTemplateKey(
  slide: ManagedLayoutPublicationSlide,
  mappings: ReadonlyMap<string, string | null>,
): string | null {
  const mapped = mappings.get(slide.slideKey);
  if (mapped?.trim()) return mapped.trim();
  if (slide.templateKey?.trim()) return slide.templateKey.trim();
  return SLIDE_TEMPLATE_MAP[slide.slideKey] ?? null;
}

function isCompatible(document: MasterLayoutDocument, templateKey: string | null): boolean {
  return !!templateKey
    && (TEMPLATE_KEYS as readonly string[]).includes(templateKey)
    && isLayoutCompatible(document, templateKey as TemplateKey);
}

function inRequestedScope(scope: ManagedLayoutPublicationScope, slide: ManagedLayoutPublicationSlide): boolean {
  if (scope === "ALL") return true;
  if (scope === "MEMBER_SLIDES") return slide.slideType !== "STATIC";
  return slide.slideType === "STATIC";
}

/**
 * Returns null for a legacy document. Managed documents must use this plan so
 * no route can accidentally broaden a category-specific renderer into a
 * Chapter-wide default.
 */
export function planManagedLayoutPublication(
  input: ManagedLayoutPublicationInput,
): ManagedLayoutPublicationPlan | null {
  const document = parseManagedLayoutDocument(input.document);
  if (!document) return null;

  // Geometry validates against the live ChapterTheme, but its fitted output
  // is deliberately not persisted. The immutable snapshot remains the base
  // document selected by the administrator.
  const geometry = validateManagedLayoutGeometry(document, input.theme);

  const mappings = new Map(input.roleMappings.map((mapping) => [mapping.slideId, mapping.templateKey]));
  const ownedSlides = new Map(input.slides.map((slide) => [slide.slideKey, slide]));
  let selected: ManagedLayoutPublicationSlide[];

  if (input.scope === "CUSTOM") {
    const selectedSlideKeys = input.selectedSlideKeys ?? [];
    if (selectedSlideKeys.length === 0) {
      throw new ManagedLayoutPublicationError(400, "Choose at least one compatible slide in Slide Manager.");
    }
    if (new Set(selectedSlideKeys).size !== selectedSlideKeys.length) {
      throw new ManagedLayoutPublicationError(400, "Choose each compatible slide only once in Slide Manager.");
    }
    selected = selectedSlideKeys.map((slideKey) => {
      const slide = ownedSlides.get(slideKey);
      // The planner only receives chapter-owned, unarchived rows. Treat an
      // absent key as opaque to avoid revealing another chapter's slide.
      if (!slide) throw new ManagedLayoutPublicationError(404, "Slide definition not found");
      return slide;
    });
    const incompatible = selected.find((slide) => !isCompatible(document, effectiveTemplateKey(slide, mappings)));
    if (incompatible) {
      throw new ManagedLayoutPublicationError(
        400,
        "This managed layout is not compatible with a selected slide. Choose compatible slides in Slide Manager.",
      );
    }
  } else {
    selected = input.slides.filter((slide) =>
      inRequestedScope(input.scope, slide)
      && isCompatible(document, effectiveTemplateKey(slide, mappings)),
    );
    if (selected.length === 0) {
      throw new ManagedLayoutPublicationError(
        400,
        "No compatible slides are available in this scope. Choose compatible slides in Slide Manager.",
      );
    }
  }

  return {
    slideKeys: selected.map((slide) => slide.slideKey),
    snapshot: document,
    suppressChapterChrome: geometry.suppressChapterChrome,
  };
}
