"""
BNI Kronos PPT Maker -- Slide Templates
Entry point: TEMPLATE_MAP and build_full_presentation.
"""
import os
import io

from pptx import Presentation
from theme import SLIDE_W, SLIDE_H, THEME_PATH, title_case

# Import all template builders
from templates_person import (
    build_single_person_slide, build_side_by_side_slide,
    build_multi_person_slide, build_three_person_slide,
    build_four_person_slide, build_committee_slide, build_grid_slide,
)
from templates_content import (
    build_welcome_slide, build_video_slide, build_stats_slide,
    build_person_stats_slide, build_ethics_slide,
    build_text_content_slide, build_sponsor_slide, build_champion_slide,
)
from templates_weekly import (
    build_weekly_presentation_slide, build_referrals_testimonials_slide,
)
from templates_misc import (
    build_visitor_welcome_slide, build_title_only_slide,
    build_i_have_slide, build_speaker_rotation_slide,
    build_big_value_slide, build_core_values_slide,
    build_image_slide, build_member_stats_slide,
    build_renewal_columns_slide, build_investment_card_slide,
)

TEMPLATE_MAP = {
    'welcome': build_welcome_slide,
    'video': build_video_slide,
    'single_person': build_single_person_slide,
    'side_by_side': build_side_by_side_slide,
    'three_person': build_three_person_slide,
    'four_person': build_four_person_slide,
    'committee': build_committee_slide,
    'grid': build_grid_slide,
    'multi_person': build_multi_person_slide,
    'stats': build_stats_slide,
    'person_stats': build_person_stats_slide,
    'ethics': build_ethics_slide,
    'weekly_presentation': build_weekly_presentation_slide,
    'referrals_testimonials': build_referrals_testimonials_slide,
    'sponsor': build_sponsor_slide,
    'text_content': build_text_content_slide,
    'champion': build_champion_slide,
    'visitor_welcome': build_visitor_welcome_slide,
    'title_only': build_title_only_slide,
    'i_have': build_i_have_slide,
    'speaker_rotation': build_speaker_rotation_slide,
    'big_value': build_big_value_slide,
    'core_values': build_core_values_slide,
    'image_slide': build_image_slide,
    'member_stats': build_member_stats_slide,
    'renewal_columns': build_renewal_columns_slide,
    'investment_card': build_investment_card_slide,
}


def build_full_presentation(slides_config, output_path=None):
    """Build a complete BNI Kronos presentation from a list of slide configs."""
    prs = Presentation(THEME_PATH) if os.path.exists(THEME_PATH) else Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H

    # Remove the blank slide that comes from the theme template
    if prs.slides and len(prs.slides) > 0:
        rId = prs.slides._sldIdLst[0].get('{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id')
        if rId:
            prs.part.drop_rel(rId)
            prs.slides._sldIdLst.remove(prs.slides._sldIdLst[0])

    NAME_KEYS = {'name', 'sponsor_name', 'next_presenter', 'company', 'business_type', 'subtitle'}

    for slide_cfg in slides_config:
        template_name = slide_cfg.get('template', 'welcome')
        data = slide_cfg.get('data', {})

        # Title-case name fields
        for key in NAME_KEYS:
            val = data.get(key)
            if val and isinstance(val, str):
                data[key] = title_case(val)
        if 'people' in data and isinstance(data['people'], list):
            for person in data['people']:
                if isinstance(person, dict):
                    for key in NAME_KEYS:
                        val = person.get(key)
                        if val and isinstance(val, str):
                            person[key] = title_case(val)
        if 'rows' in data and isinstance(data['rows'], list):
            for row in data['rows']:
                if isinstance(row, list):
                    for person in row:
                        if isinstance(person, dict):
                            for key in NAME_KEYS:
                                val = person.get(key)
                                if val and isinstance(val, str):
                                    person[key] = title_case(val)
        if '_cards' in data and isinstance(data['_cards'], list):
            for card in data['_cards']:
                if isinstance(card, dict):
                    for key in NAME_KEYS:
                        val = card.get(key)
                        if val and isinstance(val, str):
                            card[key] = title_case(val)

        builder_fn = TEMPLATE_MAP.get(template_name)
        if builder_fn:
            builder_fn(prs, data)

    if output_path:
        prs.save(output_path)
    else:
        buf = io.BytesIO()
        prs.save(buf)
        buf.seek(0)
        return buf
