"""Tests for templates_sponsors — Silver Sponsors video-sequence renderer.

Covers the dispatcher + both unit renderers (name card, full-bleed video).
Tests run standalone with: python -m pytest ppt-service/tests/test_templates_sponsors.py -v
"""
import os
import sys
from unittest import mock

import pytest
from pptx import Presentation

# Make ppt-service/ importable when pytest is invoked from the repo root.
PPT_SERVICE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), os.pardir))
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from theme import SLIDE_W, SLIDE_H, THEME_PATH  # noqa: E402
import templates_sponsors  # noqa: E402
from templates_sponsors import (  # noqa: E402
    build_sponsor_unit,
    build_sponsor_name_card_slide,
    build_sponsor_video_slide,
)


# ---------- helpers ----------

def _new_prs():
    """Build a fresh Presentation seeded with the Kronos theme (layout 11).

    Production code loads THEME_PATH so `slide_layouts[11]` (Kronos content
    layout) exists. Blank Presentations only have ~11 default layouts, so
    we need the theme here for parity with production rendering.
    """
    if os.path.exists(THEME_PATH):
        prs = Presentation(THEME_PATH)
    else:
        prs = Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H
    return prs


def _iter_all_text(slide):
    """Yield every run.text string across all shapes with a text_frame."""
    for shape in slide.shapes:
        if shape.has_text_frame:
            for paragraph in shape.text_frame.paragraphs:
                for run in paragraph.runs:
                    yield run.text


def _make_fake_mp4(path):
    """Write a byte-valid-looking .mp4 stub so os.path.exists() is True.

    python-pptx's add_movie only needs the file to exist and be readable —
    it embeds bytes verbatim and does not parse the container. Keep this
    small so tests stay fast.
    """
    # Minimal ftyp box: 20 bytes total (size=20, type=ftyp, major=isom, minor=0, compat=isom)
    data = b'\x00\x00\x00\x14ftypisom\x00\x00\x00\x00isom'
    with open(path, 'wb') as f:
        f.write(data)


def _make_fake_jpg(path):
    """Write a minimal JPEG so python-pptx add_picture accepts it.

    A 1x1 white pixel via the smallest valid JPEG bytes.
    """
    # Tiny 1x1 white JPEG (well-known minimal baseline encoding).
    import base64
    jpg_b64 = (
        b'/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0a'
        b'HBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIy'
        b'MjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIA'
        b'AhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQA'
        b'AAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3'
        b'ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWm'
        b'p6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oADAMB'
        b'AAIRAxEAPwD3+iiigD//2Q=='
    )
    with open(path, 'wb') as f:
        f.write(base64.b64decode(jpg_b64))


# ---------- fixtures ----------

@pytest.fixture
def tmp_video(tmp_path):
    vid = tmp_path / 'sample.mp4'
    _make_fake_mp4(str(vid))
    return str(vid)


@pytest.fixture
def tmp_photo(tmp_path):
    img = tmp_path / 'photo.jpg'
    _make_fake_jpg(str(img))
    return str(img)


# ========== build_sponsor_unit dispatcher ==========

def test_dispatch_name_unit_produces_slide_with_name_text(tmp_photo):
    prs = _new_prs()
    data = {
        '__unit': 'name',
        'name': 'Stavan Pandya',
        'company': 'Moneymine Professional Services',
        'category': 'Retail Loan',
        'photo': tmp_photo,
    }
    slide = build_sponsor_unit(prs, data)

    assert slide is not None
    assert len(prs.slides) == 1
    assert len(slide.shapes) > 0, 'name card should render at least one shape'

    texts = list(_iter_all_text(slide))
    joined = ' '.join(texts)
    assert 'Stavan Pandya' in joined
    assert 'Moneymine Professional Services' in joined
    assert 'Retail Loan' in joined


def test_dispatch_name_unit_omits_title_bar(tmp_photo):
    """Sponsor name cards pass title='' so no title bar is added."""
    prs = _new_prs()
    data = {
        '__unit': 'name',
        'name': 'Test Person',
        'company': 'Test Co',
        'category': 'Test Cat',
        'photo': tmp_photo,
    }
    slide = build_sponsor_unit(prs, data)
    texts = list(_iter_all_text(slide))
    # The default title ('Announcement') must not appear since title=''.
    assert 'Announcement' not in texts


def test_dispatch_video_unit_produces_fullbleed_movie(tmp_video):
    prs = _new_prs()
    data = {'__unit': 'video', 'video_path': tmp_video}
    slide = build_sponsor_unit(prs, data)

    assert slide is not None

    # Find the movie (picture-shape holding the embedded video) — add_movie
    # produces a shape at the declared (left, top, width, height).
    fullbleed = [
        s for s in slide.shapes
        if s.left == 0 and s.top == 0
        and int(s.width) == int(SLIDE_W) and int(s.height) == int(SLIDE_H)
    ]
    # Expect at least two (black bg rect + movie), both sized to the canvas.
    assert len(fullbleed) >= 2, (
        f'expected black bg + movie at full canvas, got {len(fullbleed)}'
    )


def test_dispatch_video_unit_has_no_title_chrome(tmp_video):
    """Full-bleed video slide should not emit a title textbox."""
    prs = _new_prs()
    data = {'__unit': 'video', 'video_path': tmp_video}
    slide = build_sponsor_unit(prs, data)
    texts = [t for t in _iter_all_text(slide) if t.strip()]
    assert texts == [], f'expected no text chrome, got {texts!r}'


def test_dispatch_unknown_unit_raises_value_error():
    prs = _new_prs()
    with pytest.raises(ValueError):
        build_sponsor_unit(prs, {'__unit': 'mystery'})


def test_dispatch_missing_unit_raises_value_error():
    prs = _new_prs()
    with pytest.raises(ValueError):
        build_sponsor_unit(prs, {})


def test_dispatch_none_data_raises_value_error():
    prs = _new_prs()
    with pytest.raises(ValueError):
        build_sponsor_unit(prs, None)


# ========== build_sponsor_video_slide ==========

def test_video_slide_full_bleed_geometry(tmp_video):
    prs = _new_prs()
    slide = build_sponsor_video_slide(prs, {'video_path': tmp_video})

    # At least the black bg rectangle should cover the canvas even if the
    # movie embed is skipped for any reason.
    fullbleed = [
        s for s in slide.shapes
        if s.left == 0 and s.top == 0
        and int(s.width) == int(SLIDE_W) and int(s.height) == int(SLIDE_H)
    ]
    assert len(fullbleed) >= 1


def test_video_slide_empty_path_renders_placeholder():
    """Empty video_path must not crash — falls back to black rectangle.

    The underlying _add_video_with_black_bg helper already behaves this way
    for missing files; exercised here as a contract test.
    """
    prs = _new_prs()
    slide = build_sponsor_video_slide(prs, {'video_path': ''})
    # Placeholder black bg covers the full canvas.
    fullbleed = [
        s for s in slide.shapes
        if s.left == 0 and s.top == 0
        and int(s.width) == int(SLIDE_W) and int(s.height) == int(SLIDE_H)
    ]
    assert len(fullbleed) >= 1
    # No text chrome.
    assert [t for t in _iter_all_text(slide) if t.strip()] == []


def test_video_slide_none_data_renders_placeholder():
    prs = _new_prs()
    slide = build_sponsor_video_slide(prs, None)
    fullbleed = [
        s for s in slide.shapes
        if s.left == 0 and s.top == 0
        and int(s.width) == int(SLIDE_W) and int(s.height) == int(SLIDE_H)
    ]
    assert len(fullbleed) >= 1


# ========== build_sponsor_name_card_slide delegation ==========

def test_name_card_delegates_to_single_person(tmp_photo):
    """build_sponsor_name_card_slide forwards fields to build_single_person_slide."""
    prs = _new_prs()
    data = {
        'name': 'Stavan Pandya',
        'company': 'Moneymine Professional Services',
        'category': 'Retail Loan',
        'photo': tmp_photo,
    }

    with mock.patch.object(
        templates_sponsors, 'build_single_person_slide', autospec=True
    ) as spy:
        # Return a sentinel so the wrapper forwards the return value.
        sentinel = object()
        spy.return_value = sentinel
        result = build_sponsor_name_card_slide(prs, data)

    assert result is sentinel
    assert spy.call_count == 1
    call_args, call_kwargs = spy.call_args
    # Positional: (prs, forwarded_data_dict)
    forwarded = call_args[1] if len(call_args) > 1 else call_kwargs.get('data')
    assert forwarded is not None
    assert forwarded.get('name') == 'Stavan Pandya'
    assert forwarded.get('company') == 'Moneymine Professional Services'
    assert forwarded.get('category') == 'Retail Loan'
    assert forwarded.get('photo') == tmp_photo
    # Title must be empty string (omits title bar).
    assert forwarded.get('title', None) == ''


def test_name_card_respects_explicit_title(tmp_photo):
    """If data includes a non-empty title, forward it (opt-in override)."""
    prs = _new_prs()
    data = {'name': 'X', 'company': 'Y', 'category': 'Z', 'photo': tmp_photo, 'title': 'Sponsor'}
    with mock.patch.object(
        templates_sponsors, 'build_single_person_slide', autospec=True
    ) as spy:
        build_sponsor_name_card_slide(prs, data)
    _, _ = spy.call_args
    forwarded = spy.call_args.args[1]
    assert forwarded.get('title') == 'Sponsor'


def test_name_card_no_role_field_passed(tmp_photo):
    """Sponsors don't carry role/subtitle — ensure none is added."""
    prs = _new_prs()
    data = {'name': 'X', 'company': 'Y', 'category': 'Z', 'photo': tmp_photo}
    with mock.patch.object(
        templates_sponsors, 'build_single_person_slide', autospec=True
    ) as spy:
        build_sponsor_name_card_slide(prs, data)
    forwarded = spy.call_args.args[1]
    # No subtitle/role means the role chrome (accent line, role textbox) stays hidden.
    assert not forwarded.get('subtitle')
    assert not forwarded.get('role')


# ========== TEMPLATE_MAP registration ==========

def test_template_map_registers_sponsor_video_sequence():
    from slide_templates import TEMPLATE_MAP
    assert 'sponsor_video_sequence' in TEMPLATE_MAP
    assert TEMPLATE_MAP['sponsor_video_sequence'] is build_sponsor_unit
