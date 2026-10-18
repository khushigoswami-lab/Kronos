import { describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/prisma', () => ({ prisma: {} }));
import { applyGeneratedSlideDefinitionConfig } from '../build-chapter-generated-slides';
import * as resolver from '@/lib/central-stats-resolver';

describe('K61 C+ contract', () => {
  it('cards_baseline', () => {
    for (const key of ['slide_28_global_stats','slide_29_india_stats__clone_2']) {
      for (const cards of [[{stats:'[{"value":" 01,002 ","label":"EXACT"}]'}], [], null, {}, 'malformed']) {
        const config = { _cards: cards, hasOverride: true, stats: 'invalid root' };
        const original = structuredClone(config);
        const slides = {};
        expect(() => applyGeneratedSlideDefinitionConfig(slides,[{slideKey:key,config}],{centralStats:{available:false}})).not.toThrow();
        expect(slides).toHaveProperty(key);
        expect((slides as Record<string, typeof config>)[key]._cards).toEqual(cards);
        expect(config).toEqual(original);
      }
    }
  });
  it('cards_privacy', () => {
    const warning = resolver.statsCardsWarning([
      {slideKey:'slide_28_global_stats',config:{_cards:[{stats:'PRIVATE STAT TEXT'}]}},
      {slideKey:'slide_29_india_stats',config:{_cards:null}},
      {slideKey:'unrelated',config:{_cards:[1,2,3]}},
    ]);
    expect(warning).toEqual({code:'STATS_CARDS_PRESENT',slideCount:2,cardCount:1});
    expect(JSON.stringify(warning)).not.toContain('PRIVATE');
    expect(resolver.hasStatsCards('slide_28_global_stats',Object.create({_cards:[]}))).toBe(false);
  });
});

it('no_cards_parity generator uses the shared result for null, inherited and flagless rows',()=>{
 const central={available:true,revision:4,globalStats:[{value:'999',label:'Central'}]};
 for(const config of [null,{}, {hasOverride:false,stats:'dormant'}, {stats:[{value:' 01,002 ',label:'EXACT'}]}]){
  const slides:Record<string,Record<string,unknown>>={};applyGeneratedSlideDefinitionConfig(slides,[{slideKey:'slide_28_global_stats',config}],{centralStats:central});
  const expected=resolver.resolveEffectiveStatsSlideConfig('slide_28_global_stats',config,central);
  expect(expected.ok).toBe(true);if(expected.ok){expect(slides.slide_28_global_stats.stats).toEqual(expected.rows);expect(slides.slide_28_global_stats.title).toBe(expected.title);}
 }
});
