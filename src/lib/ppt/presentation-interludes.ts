import { createHash } from 'node:crypto';
import { z } from 'zod';
import { planInterludes } from './interlude-planner';

const sourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('power_slots') }).strict(),
  z.object({ kind: z.literal('fastest_finger_first') }).strict(),
  z.object({ kind: z.literal('static_slide'), slideDefinitionId: z.string().uuid() }).strict(),
]);
const laneSchema = z.array(sourceSchema).max(24).refine(
  sources => new Set(sources.map(s => JSON.stringify(s))).size === sources.length,
  'A slide can be selected only once in each presentation',
);
export const presentationInterludesSchema = z.object({ version: z.literal(1), weekly: laneSchema.optional(), rnt: laneSchema.optional() }).strict().refine(
  configuration => !configuration.weekly?.some(source => source.kind === 'fastest_finger_first')
    && !configuration.rnt?.some(source => source.kind === 'power_slots'),
  'Power Slots belong to Weekly Presentation; Fastest Finger First belongs to Referrals & Testimonials',
);
export type PresentationInterludes = z.infer<typeof presentationInterludesSchema>;
export type InterludeSource = z.infer<typeof sourceSchema>;
export type InterludeDefinition = { id: string; slideKey: string; slideType: string; templateKey: string; isEnabled: boolean; isArchived?: boolean; config: unknown; label?: string };
type Data = Record<string, any>;
function record(value: unknown): Data { return value && typeof value === 'object' && !Array.isArray(value) ? value as Data : {}; }
export function readPresentationInterludes(settings: unknown): PresentationInterludes {
  const parsed = presentationInterludesSchema.safeParse(record(settings).presentationInterludes);
  return parsed.success ? parsed.data : { version: 1 };
}
export function interludeRevision(settings: unknown): string {
  return createHash('sha256').update(JSON.stringify(record(settings).presentationInterludes ?? null)).digest('hex');
}
function text(value: unknown): string { return typeof value === 'string' ? value.trim() : ''; }
function mediaPath(def: InterludeDefinition, props: Data): string {
  return def.templateKey === 'video' ? text(props.video_path) : text(props.image) || text(props.photo);
}
export function isEligibleInterludeDefinition(def: InterludeDefinition, props = record(def.config), assetAvailable?: (path: string) => boolean): boolean {
  return def.slideType === 'STATIC' && def.isEnabled && !def.isArchived
    && ['image_slide', 'video'].includes(def.templateKey) && Boolean(mediaPath(def, props))
    && (!assetAvailable || assetAvailable(mediaPath(def, props)));
}

const LANES = { weekly: 'slide_46_weekly_presentation', rnt: 'slide_66_referrals_testimonials' } as const;
export function isPresentationLane(slideKey: string): boolean { return Object.values(LANES).includes(slideKey as typeof LANES[keyof typeof LANES]); }

/** Select the same 1-based card that occupies this position in the exported lane. */
export function selectPresentationPreview(slides: Record<string, Data>, slideKey: string, page: number): { data: Data; sourceSlideKey: string; template?: string } | null {
  const cards = slides[slideKey]?._cards;
  if (!Array.isArray(cards) || !Number.isInteger(page) || page < 1 || page > cards.length) return null;
  const card = record(cards[page - 1]);
  return card.__unit === 'static_interlude'
    ? { data: record(card.props), sourceSlideKey: card.sourceSlideKey, template: card.template }
    : { data: card, sourceSlideKey: slideKey };
}

/** Resolve valid units before placing breaks; output is shared by preview and export. */
export function applyPresentationInterludes(
  slides: Record<string, Data>,
  definitions: readonly InterludeDefinition[],
  configuration: PresentationInterludes,
  enabled: Record<string, boolean> = {},
  assetAvailable: (path: string) => boolean = () => true,
): { slides: Record<string, Data>; enabled: Record<string, boolean> } {
  const output = { ...slides };
  const visibility = { ...enabled };
  const cardsFor = (key: string): Data[] => Array.isArray(slides[key]?._cards) ? slides[key]._cards.map(record) : [];
  const powerDefinition = definitions.find(d => d.slideKey === 'slide_46a_power_slots');
  const fffDefinition = definitions.find(d => d.slideKey === 'slide_60a_fastest_finger_first');
  const builtinAllowed = (def?: InterludeDefinition) => Boolean(def?.isEnabled && !def.isArchived);
  const powerUnits = builtinAllowed(powerDefinition)
    ? cardsFor(LANES.weekly).filter(c => c.__unit === 'power_slot' && ['image', 'video'].includes(c.media_type) && text(c.media_path) && assetAvailable(c.media_path))
    : [];
  const fffUnits = builtinAllowed(fffDefinition)
    ? cardsFor(LANES.rnt).filter(c => c.__unit === 'fff' && text(c.name)) : [];

  for (const [lane, key] of Object.entries(LANES) as Array<[keyof typeof LANES, string]>) {
    if (!slides[key] || enabled[key] === false) continue;
    const presenters = cardsFor(key).filter(c => !c.__unit).map(c => ({ ...c }));
    const sources = configuration[lane] ?? [{ kind: lane === 'weekly' ? 'power_slots' : 'fastest_finger_first' }];
    const units: Array<Data & { id: string }> = [];
    for (const source of sources) {
      if (source.kind === 'power_slots' || source.kind === 'fastest_finger_first') {
        const cards = source.kind === 'power_slots' ? powerUnits : fffUnits;
        cards.forEach((card, index) => units.push({ ...card, id: `${source.kind}:${index}` }));
        continue;
      }
      const definition = definitions.find(d => d.id === source.slideDefinitionId);
      if (!definition) continue;
      const props = record(slides[definition.slideKey] ?? definition.config);
      if (!isEligibleInterludeDefinition(definition, props) || !assetAvailable(mediaPath(definition, props))) continue;
      units.push({ id: definition.id, __unit: 'static_interlude', sourceSlideKey: definition.slideKey, template: definition.templateKey, title: text(props.title) || definition.label || '', props: { ...props } });
    }
    const plan = planInterludes(presenters.length, units);
    const cards: Data[] = [];
    presenters.forEach((presenter, index) => {
      cards.push(presenter);
      for (const entry of plan) {
        if (entry.afterPresenter !== index + 1) continue;
        cards.push({ ...entry.unit });
        if (entry.unit.__unit === 'static_interlude') visibility[entry.unit.sourceSlideKey] = false;
      }
    });
    cards.forEach((card, index) => {
      const next = cards[index + 1];
      card.next_presenter = next ? (text(next.__unit ? next.title : next.name) || text(next.name)) : '';
    });
    output[key] = { ...slides[key], _cards: cards };
  }
  return { slides: output, enabled: visibility };
}
