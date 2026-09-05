"""Education Slot — dispatches to video/image/external_pptx based on the
asset the admin uploaded via /slide-manager. Rendering rules per user spec
2026-05-08:
  - video uploaded   → full-bleed video (matches National Anthem)
  - image uploaded   → constrained image with header/footer chrome visible
                       (NOT full-bleed; explicit full_slide=false override)
  - pptx uploaded    → external pptx merge (matches Networking Education Slides)
  - nothing uploaded → skip the slide entirely (return None)
"""
from templates_content import build_video_slide, build_external_pptx_slide
from templates_misc import build_image_slide


def build_education_slot_slide(prs, data=None):
    data = data or {}
    if data.get('video_path'):
        return build_video_slide(prs, data)
    if data.get('image'):
        # Override full_slide to false so image stays inside the safe zone.
        # Do not mutate caller's dict.
        return build_image_slide(prs, {**data, 'full_slide': 'false'})
    if data.get('pptx_path'):
        return build_external_pptx_slide(prs, data)
    if data.get('_is_preview'):
        return build_video_slide(prs, {**data, 'title': data.get('title') or 'Education Slot'})
    return None
