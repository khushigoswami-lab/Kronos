/**
 * One valid source unit ready to be placed between presenter cards.
 *
 * Validation and expansion intentionally happen before this pure planner:
 * disabled/missing sources are omitted by the caller, while one configured
 * source can expand to several valid units (for example, legacy Power Slots).
 */
export interface InterludeUnit {
  id: string;
}

export interface PlannedInterlude<T extends InterludeUnit> {
  unit: T;
  /** 1-based presenter count after which this unit is emitted. */
  afterPresenter: number;
}

/**
 * Place already-valid interlude units across actual presenter cards.
 *
 * Normal runs use floor(i * presenters / (units + 1)), which keeps the
 * intervals balanced without a break before the first presenter. When there
 * are more breaks than presenters, units are grouped after real presenters in
 * stable input order instead of emitting a leading break.
 */
export function planInterludes<T extends InterludeUnit>(
  presenterCount: number,
  validUnits: readonly T[],
): PlannedInterlude<T>[] {
  const presenters = Number.isFinite(presenterCount)
    ? Math.max(0, Math.floor(presenterCount))
    : 0;

  if (presenters === 0 || validUnits.length === 0) return [];

  const unitCount = validUnits.length;
  return validUnits.map((unit, index) => {
    const ordinal = index + 1;
    const afterPresenter = unitCount > presenters
      ? Math.ceil((ordinal * presenters) / unitCount)
      : Math.max(1, Math.floor((ordinal * presenters) / (unitCount + 1)));

    return { unit, afterPresenter };
  });
}
