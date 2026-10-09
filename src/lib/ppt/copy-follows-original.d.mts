export interface CopyDefinition {
  id?: string; chapterId?: string; slideKey: string; copyOfSlideId?: string | null;
  label?: string; section?: string; displayOrder?: number; isEnabled?: boolean; isArchived?: boolean;
  templateKey?: string | null; effectiveTemplateKey?: string | null; masterLayoutId?: string | null; appliedLayoutSnapshot?: unknown;
}
export interface LogicalCopy { copyKey: string; copyId: string; rootKey: string; rootId: string; isEnabled?: boolean }
export interface CopyIndex<T extends CopyDefinition> { copies: LogicalCopy[]; warnings: { copyKey: string; copyId?: string; reason: string }[]; rootFor(def: T): T | null }
export const NON_COPYABLE_SLIDE_KEYS: Set<string>;
export function buildCopyIndex<T extends CopyDefinition>(defs: readonly T[]): CopyIndex<T>;
export function applyCopiesFollowOriginal<T>(slides: Record<string, T>, copies: readonly Pick<LogicalCopy, 'copyKey' | 'rootKey'>[]): { copyKey: string; reason: string }[];
export function withOriginalLayouts<T extends CopyDefinition>(defs: readonly T[]): T[];
export function buildSlideCopies<T extends CopyDefinition>(defs: readonly T[], index?: CopyIndex<T>): { id: string; copy_of: string; label?: string; section?: string; order?: number }[];
export function copyDeckAllowed<T extends CopyDefinition>(def: T, index: CopyIndex<T>, allowedKeys: ReadonlySet<string> | null | undefined): boolean;
export function includeCopySlideOrder<T extends CopyDefinition>(order: readonly string[], defs: readonly T[], index: CopyIndex<T>, allowedKeys: ReadonlySet<string> | null | undefined): string[];
export function copyDefinitionMetadata<T extends CopyDefinition>(def: T, defs: readonly T[], index?: CopyIndex<T>): { copyOf: Pick<T, 'id' | 'slideKey' | 'label' | 'section' | 'displayOrder'> | null; copies: Pick<T, 'id' | 'slideKey' | 'label' | 'section' | 'displayOrder'>[] };
