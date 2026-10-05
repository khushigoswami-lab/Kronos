import { describe, expect, it } from 'vitest';
import {
  presentationInterludesSchema, readPresentationInterludes, interludeRevision,
  isEligibleInterludeDefinition, applyPresentationInterludes,
  selectPresentationPreview,
} from '../presentation-interludes';

const imageId = '3b85ea9e-9d22-4855-bdb7-e2e5bf82a6a3';
const image = { id: imageId, slideKey: 'custom_image', slideType: 'STATIC', templateKey: 'image_slide', label: 'Attention break', isEnabled: true, isArchived: false, config: { image: '/uploads/slide-content/break.png' } };
const presenters = (count: number) => Array.from({ length: count }, (_, i) => ({ member_id: String(i), name: `Member ${i + 1}`, next_presenter: 'legacy' }));
const weekly = 'slide_46_weekly_presentation';
const rnt = 'slide_66_referrals_testimonials';

describe('chapter presentation interludes', () => {
  it('keeps absent lanes distinct from an explicit none and rejects duplicate sources', () => {
    expect(readPresentationInterludes({ other: true })).toEqual({ version: 1 });
    expect(readPresentationInterludes({ presentationInterludes: { version: 1, weekly: [] } })).toEqual({ version: 1, weekly: [] });
    expect(presentationInterludesSchema.safeParse({ version: 1, weekly: [{ kind: 'power_slots' }, { kind: 'power_slots' }] }).success).toBe(false);
  });
  it('hashes only this setting, including malformed stored values', () => {
    expect(interludeRevision({ otp: true })).toBe(interludeRevision({ otp: false }));
    expect(interludeRevision({ presentationInterludes: {} })).not.toBe(interludeRevision({}));
  });
  it('accepts only enabled nonarchived static image/video definitions with real media fields', () => {
    expect(isEligibleInterludeDefinition(image)).toBe(true);
    for (const changed of [{ slideType: 'DESIGNATION' }, { isEnabled: false }, { isArchived: true }, { config: { title: 'Only title' } }, { templateKey: 'multi_person' }]) {
      expect(isEligibleInterludeDefinition({ ...image, ...changed })).toBe(false);
    }
    expect(isEligibleInterludeDefinition({ ...image, templateKey: 'video', config: { video_path: '/uploads/video.mp4' } })).toBe(true);
  });
  it('places static breaks after real presenters, rewires names, and suppresses only emitted standalones', () => {
    const second = { ...image, id: '238b2222-1c4c-41da-a356-946a0a03a6e0', slideKey: 'other_image' };
    const slides = { [weekly]: { _cards: presenters(100) }, custom_image: image.config, other_image: { ...second.config, title: 'Second break' } };
    const enabled = { [weekly]: true, custom_image: true, other_image: true };
    const config = { version: 1 as const, weekly: [image, second].map(d => ({ kind: 'static_slide' as const, slideDefinitionId: d.id })) };
    const original = JSON.stringify(slides);
    const result = applyPresentationInterludes(slides, [image, second], config, enabled);
    expect(result.slides[weekly]._cards.map((c: any, i: number) => c.__unit ? i : -1).filter((i: number) => i >= 0)).toEqual([33, 67]);
    expect(result.slides[weekly]._cards[32].next_presenter).toBe('Attention break');
    expect(result.slides[weekly]._cards[33]).toMatchObject({ __unit: 'static_interlude', sourceSlideKey: 'custom_image', template: 'image_slide', props: image.config });
    expect(result.enabled.custom_image).toBe(false);
    expect(JSON.stringify(slides)).toBe(original);
  });
  it('filters a missing asset before recomputing gaps and retains its standalone visibility', () => {
    const absent = { ...image, id: '238b2222-1c4c-41da-a356-946a0a03a6e0', slideKey: 'absent', config: { image: '/missing.png' } };
    const result = applyPresentationInterludes({ [weekly]: { _cards: presenters(100) } }, [image, absent], { version: 1, weekly: [image, absent].map(d => ({ kind: 'static_slide', slideDefinitionId: d.id })) }, { [weekly]: true, custom_image: true, absent: true }, path => path !== '/missing.png');
    expect(result.slides[weekly]._cards.findIndex((c: any) => c.__unit)).toBe(50);
    expect(result.enabled.absent).toBe(true);
  });
  it('none removes old builtin units; missing lanes retain valid legacy sources independently', () => {
    const ps = { __unit: 'power_slot', title: 'Power', media_path: '/power.png', media_type: 'image' };
    const fff = { __unit: 'fff', title: 'Fastest Finger First', name: 'Assigned person' };
    const defs = [{ ...image, slideKey: 'slide_46a_power_slots', templateKey: 'power_slot' }, { ...image, slideKey: 'slide_60a_fastest_finger_first', templateKey: 'single_person' }];
    const result = applyPresentationInterludes({ [weekly]: { _cards: [...presenters(4), ps] }, [rnt]: { _cards: [...presenters(4), fff] } }, defs, { version: 1, weekly: [] });
    expect(result.slides[weekly]._cards).toHaveLength(4);
    expect(result.slides[rnt]._cards[2]).toMatchObject(fff);
    expect(result.slides[weekly]._cards[3].next_presenter).toBe('');
  });
  it('does not suppress a chosen source if its presenter lane is disabled or empty', () => {
    const config = { version: 1 as const, weekly: [{ kind: 'static_slide' as const, slideDefinitionId: imageId }] };
    for (const [count, active] of [[0, true], [4, false]] as const) {
      const result = applyPresentationInterludes({ [weekly]: { _cards: presenters(count) } }, [image], config, { [weekly]: active, custom_image: true });
      expect(result.enabled.custom_image).toBe(true);
    }
  });
  it('rejects builtin sources in lanes that do not support their renderer', () => {
    expect(presentationInterludesSchema.safeParse({version:1,weekly:[{kind:'fastest_finger_first'}]}).success).toBe(false);
    expect(presentationInterludesSchema.safeParse({version:1,rnt:[{kind:'power_slots'}]}).success).toBe(false);
  });
  it('previews the requested real card and gives a static interlude its own source and media', () => {
    const slides = { [weekly]: { _cards: [ ...presenters(2), { __unit:'static_interlude',sourceSlideKey:'custom_image',template:'image_slide',props:image.config }, ...presenters(2) ] } };
    expect(selectPresentationPreview(slides, weekly, 2)).toEqual({data:slides[weekly]._cards[1],sourceSlideKey:weekly});
    expect(selectPresentationPreview(slides, weekly, 3)).toEqual({data:image.config,sourceSlideKey:'custom_image',template:'image_slide'});
    expect(selectPresentationPreview(slides, weekly, 99)).toBeNull();
  });
});
