/** API DTOs for named theme presets (ChapterThemePreset). */
import type { ChapterThemeBrand } from "./chapter-theme-schema";

export interface ThemePresetSummary {
  id: string;
  name: string;
  isActive: boolean;
  updatedAt: string;
}

export interface ThemePresetDetail extends ThemePresetSummary {
  brand: ChapterThemeBrand;
}

/** No `fromPresetId` => copy the active ChapterTheme row (or the defaults when there is none). */
export interface CreateThemePresetBody {
  name: string;
  fromPresetId?: string;
}

export interface UpdateThemePresetBody {
  name?: string;
  brand?: ChapterThemeBrand;
  expectedUpdatedAt: string;
}
