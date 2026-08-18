"""Weekly presentation and referral/testimonial slide templates."""
import os

from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

from theme import (
    RED, DARK_RED, BLACK, WHITE, GRAY, DARK_GRAY, NEXT_GRAY,
    SLIDE_W, SLIDE_H, BNI_LOGO,
    _add_rounded_photo,
    _add_video_with_black_bg, _set_video_autoplay,
    generate_countdown_video, _generate_countdown_poster,
    fit_font_size,
)
from member_intro_media import prepare_intro_media

_INTRO_CACHE_DIR = os.path.join(
    os.path.dirname(os.path.abspath(__file__)), 'static', 'assets', 'members'
)


def _resolve_intro(data, timer):
    """Pick video_path from uploaded member media (trim/stitch) or fall through."""
    intro = prepare_intro_media(
        member_id=str(data.get('member_id') or data.get('name') or 'unknown'),
        product_service_video=data.get('productServiceVideo') or None,
        product_photos=data.get('productPhotos') or [],
        timer_seconds=timer,
        cache_dir=_INTRO_CACHE_DIR,
    )
    return str(intro) if intro else ''


def _add_countdown_badge(slide, timer, left, top, width, height,
                         audio_mode='trailing', audio_file=None):
    """Add countdown badge — square video with countdown.
    Video auto-plays on slide entry, stays at 0, doesn't block navigation.

    audio_mode (M36):
      - 'trailing' (default): end-of-timer dual-cue audio for weekly slides.
      - 'silent':             no audio stream — used by R&T (countdown must
                              not interrupt the presenter).

    audio_file: absolute path to a chapter-uploaded track (MP3/WAV/AAC/OGG).
      When set and audio_mode='silent', the track is trimmed/padded to the
      timer duration and mixed into the video. Has no effect when audio_mode
      is 'trailing' (trailing mode controls its own audio cues).
    """
    from lxml import etree

    try:
        countdown_path = generate_countdown_video(
            duration=timer, size=240, audio_mode=audio_mode, audio_file=audio_file,
        )
        poster_path = _generate_countdown_poster(duration=timer, size=240)

        # Embed countdown video
        movie_shape = slide.shapes.add_movie(
            countdown_path,
            left=int(left), top=int(top),
            width=int(width), height=int(height),
            mime_type='video/mp4',
            poster_frame_image=poster_path,
        )

        # Navigation-safe autoplay: plays on slide entry, prev/next still work,
        # does NOT auto-advance — stays at 0 until presenter clicks next.
        sp_id = str(movie_shape.shape_id)
        sld = slide._element

        # Timing XML: auto-play video on slide entry.
        # No prevCondLst/nextCondLst — lets PowerPoint handle naturally:
        #   1st back press = stops timer (rewinds animation step)
        #   2nd back press = goes to previous slide
        #   Forward = next slide
        # <p:video> media node with fill="hold" keeps last frame (0) visible
        timing_xml = f'''<p:timing xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:tnLst>
    <p:par>
      <p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot">
        <p:childTnLst>
          <p:seq concurrent="1" nextAc="seek">
            <p:cTn id="2" dur="indefinite" nodeType="mainSeq">
              <p:childTnLst>
                <p:par>
                  <p:cTn id="3" fill="hold">
                    <p:stCondLst>
                      <p:cond delay="0"/>
                    </p:stCondLst>
                    <p:childTnLst>
                      <p:par>
                        <p:cTn id="4" fill="hold">
                          <p:stCondLst>
                            <p:cond delay="0"/>
                          </p:stCondLst>
                          <p:childTnLst>
                            <p:cmd type="call" cmd="playFrom(0)">
                              <p:cBhvr>
                                <p:cTn id="5" dur="1" fill="hold"/>
                                <p:tgtEl>
                                  <p:spTgt spid="{sp_id}"/>
                                </p:tgtEl>
                              </p:cBhvr>
                            </p:cmd>
                          </p:childTnLst>
                        </p:cTn>
                      </p:par>
                    </p:childTnLst>
                  </p:cTn>
                </p:par>
              </p:childTnLst>
            </p:cTn>
          </p:seq>
          <p:video>
            <p:cMediaNode showWhenStopped="1">
              <p:cTn id="6" fill="hold" display="0">
                <p:stCondLst>
                  <p:cond delay="indefinite"/>
                </p:stCondLst>
              </p:cTn>
              <p:tgtEl>
                <p:spTgt spid="{sp_id}"/>
              </p:tgtEl>
            </p:cMediaNode>
          </p:video>
        </p:childTnLst>
      </p:cTn>
    </p:par>
  </p:tnLst>
</p:timing>'''

        # Remove existing timing, add navigation-safe version
        existing = sld.find('{http://schemas.openxmlformats.org/presentationml/2006/main}timing')
        if existing is not None:
            sld.remove(existing)
        sld.append(etree.fromstring(timing_xml))

    except Exception:
        # Fallback: static black oval badge
        badge = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            left=int(left), top=int(top),
            width=int(width), height=int(height),
        )
        badge.fill.solid()
        badge.fill.fore_color.rgb = RGBColor(0x00, 0x00, 0x00)
        badge.line.fill.background()
        badge.adjustments[0] = 0.5
        tf = badge.text_frame
        tf.word_wrap = False
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = tf.paragraphs[0]
        p.text = str(timer)
        p.font.size = Pt(44)
        p.font.color.rgb = WHITE
        p.font.bold = True
        p.font.name = 'Calibri'
        p.alignment = PP_ALIGN.CENTER


def build_weekly_presentation_slide(prs, data=None):
    """
    Member weekly presentation slide with two layouts:
    - PHOTO MODE (no video): photo left, name + business right, timer badge
    - VIDEO MODE (video uploaded): dark sidebar left, video fills right ~80%
    - POWER SLOT (C18): dispatched when data['__unit'] == 'power_slot'
    data: {
        'title': 'Weekly Presentation',
        'name': 'Stavan Pandya',
        'business_type': 'Retail Loan',
        'company': 'Moneymine Professional Services Pvt.Ltd',
        'photo': '...',
        'company_logo': '...' (optional),
        'timer': 30,
        'next_presenter': 'Vipul Prajapati',
        'video_path': '' (optional)
    }
    """
    data = data or {}

    # C18: Power Slot cards are interleaved into the weekly _cards array.
    # Dispatch to the dedicated power_slot template rather than attempting
    # to render them as a member card.
    if data.get('__unit') == 'power_slot':
        from templates_power_slot import build_power_slot_slide
        return build_power_slot_slide(prs, data)
    timer = int(data.get('timer', 30))
    audio_file = data.get('audio_file', None)
    intro_path = _resolve_intro(data, timer)
    video_path = intro_path or data.get('video_path', '')
    _is_url = video_path and (video_path.startswith('http://') or video_path.startswith('https://'))
    has_video = video_path and not _is_url and os.path.exists(video_path)

    slide = prs.slides.add_slide(prs.slide_layouts[11])

    if has_video:
        # === VIDEO MODE LAYOUT ===
        LEFT_W = Inches(5.0)
        BOTTOM_H = Inches(0.85)

        # Left panel background (light gray)
        panel = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE,
            left=0, top=0,
            width=int(LEFT_W), height=int(SLIDE_H),
        )
        panel.fill.solid()
        panel.fill.fore_color.rgb = RGBColor(0xF7, 0xF7, 0xF7)
        panel.line.fill.background()

        # BNI Kronos logo (top center of left panel)
        if data.get('_is_kronos_chapter', True) and os.path.exists(BNI_LOGO):
            logo_w = Inches(2.2)
            logo_h = Inches(1.15)
            slide.shapes.add_picture(
                BNI_LOGO,
                left=int((LEFT_W - logo_w) / 2),
                top=int(Inches(0.2)),
                width=logo_w, height=logo_h,
            )

        # Member photo (large, centered below logo)
        photo_w = Inches(3.4)
        photo_h = Inches(3.1)
        photo_left = int((LEFT_W - photo_w) / 2)
        photo_top = int(Inches(1.5))
        photo_path = data.get('photo', '')
        if photo_path and os.path.exists(photo_path):
            slide.shapes.add_picture(
                photo_path,
                left=photo_left, top=photo_top,
                width=photo_w, height=photo_h,
            )
        else:
            ph = slide.shapes.add_shape(
                MSO_SHAPE.RECTANGLE,
                left=photo_left, top=photo_top,
                width=int(photo_w), height=int(photo_h),
            )
            ph.fill.solid()
            ph.fill.fore_color.rgb = RGBColor(0xCC, 0xCC, 0xCC)
            ph.line.fill.background()

        # Member name (red, bold)
        name = data.get('name', '')
        if name:
            name_size = Pt(22) if len(name) <= 18 else Pt(18) if len(name) <= 24 else Pt(15)
            name_box = slide.shapes.add_textbox(
                left=int(Inches(0.15)), top=int(Inches(4.75)),
                width=int(LEFT_W - Inches(0.3)), height=int(Inches(0.6)),
            )
            tf = name_box.text_frame
            tf.word_wrap = True
            p = tf.paragraphs[0]
            p.text = name
            p.font.size = name_size
            p.font.color.rgb = RED
            p.font.bold = True
            p.alignment = PP_ALIGN.CENTER

        # Company logo (if available) or company name text
        company_logo = data.get('company_logo', '')
        company = data.get('company', '')
        if company_logo and os.path.exists(company_logo):
            clogo_w = Inches(2.6)
            clogo_h = Inches(0.9)
            slide.shapes.add_picture(
                company_logo,
                left=int((LEFT_W - clogo_w) / 2),
                top=int(Inches(5.45)),
                width=clogo_w, height=clogo_h,
            )
        elif company:
            comp_box = slide.shapes.add_textbox(
                left=int(Inches(0.15)), top=int(Inches(5.45)),
                width=int(LEFT_W - Inches(0.3)), height=int(Inches(0.5)),
            )
            tf = comp_box.text_frame
            tf.word_wrap = True
            p = tf.paragraphs[0]
            p.text = company
            p.font.size = Pt(13)
            p.font.color.rgb = DARK_GRAY
            p.font.bold = False
            p.alignment = PP_ALIGN.CENTER

        # Category label at bottom of left panel (red pill)
        biz_type = data.get('business_type', '')
        if biz_type:
            short_cat = biz_type.split('>')[-1].strip() if '>' in biz_type else biz_type
            cat_label_h = Inches(0.55)
            cat_label_top = int(SLIDE_H - cat_label_h - Inches(0.15))
            cat_bg = slide.shapes.add_shape(
                MSO_SHAPE.RECTANGLE,
                left=int(Inches(0.15)), top=cat_label_top,
                width=int(LEFT_W - Inches(0.3)), height=int(cat_label_h),
            )
            cat_bg.fill.solid()
            cat_bg.fill.fore_color.rgb = RED
            cat_bg.line.fill.background()

            cat_box = slide.shapes.add_textbox(
                left=int(Inches(0.15)), top=cat_label_top,
                width=int(LEFT_W - Inches(0.3)), height=int(cat_label_h),
            )
            tf = cat_box.text_frame
            tf.vertical_anchor = MSO_ANCHOR.MIDDLE
            p = tf.paragraphs[0]
            p.text = f"Category:  {short_cat}"
            p.font.size = Pt(14)
            p.font.color.rgb = WHITE
            p.font.bold = True
            p.alignment = PP_ALIGN.CENTER

        # Video fills right panel (full height minus bottom bar)
        vid_left = int(LEFT_W)
        vid_w = int(SLIDE_W - LEFT_W)
        vid_h = int(SLIDE_H - BOTTOM_H)
        _add_video_with_black_bg(slide, video_path, vid_left, 0, vid_w, vid_h, autoplay=True)

        # Bottom bar (right side only): red background
        bottom_top = int(SLIDE_H - BOTTOM_H)
        red_bar = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE,
            left=int(LEFT_W), top=bottom_top,
            width=int(SLIDE_W - LEFT_W), height=int(BOTTOM_H),
        )
        red_bar.fill.solid()
        red_bar.fill.fore_color.rgb = RED
        red_bar.line.fill.background()

        # Timer badge (right side of red bar) — only added when showTimer is explicitly enabled
        timer_w = Inches(0.75)
        timer_h = Inches(0.65)
        timer_left = int(SLIDE_W - timer_w - Inches(0.2))
        timer_top = int(bottom_top + (BOTTOM_H - timer_h) / 2)
        if data.get('show_timer') or data.get('showTimer'):
            _add_countdown_badge(slide, timer, timer_left, timer_top, timer_w, timer_h,
                                 audio_mode='silent', audio_file=audio_file)

        # "Next Presenter" text (left portion of red bar)
        next_pres = data.get('next_presenter', '')
        if next_pres:
            next_box = slide.shapes.add_textbox(
                left=int(LEFT_W), top=bottom_top,
                width=int(SLIDE_W - LEFT_W - timer_w - Inches(0.4)), height=int(BOTTOM_H),
            )
            tf = next_box.text_frame
            tf.vertical_anchor = MSO_ANCHOR.MIDDLE
            p = tf.paragraphs[0]
            p.text = f"Next Presenter \u2013 {next_pres}"
            p.font.size = Pt(18)
            p.font.color.rgb = WHITE
            p.font.bold = True
            p.alignment = PP_ALIGN.CENTER

    else:
        # === PHOTO MODE LAYOUT (no video) ===

        def _set_text_frame_defaults(tf, anchor=MSO_ANCHOR.MIDDLE):
            tf.word_wrap = True
            tf.vertical_anchor = anchor
            tf.margin_left = 0
            tf.margin_right = 0
            tf.margin_top = 0
            tf.margin_bottom = 0

        # Title — centered RED bold, vertically centered in banner band (0.27"–1.21").
        txBox = slide.shapes.add_textbox(
            left=Inches(3.0), top=Inches(0.27),
            width=Inches(7.0), height=Inches(0.94),
        )
        tf = txBox.text_frame
        _set_text_frame_defaults(tf)
        p = tf.paragraphs[0]
        p.text = data.get('title', 'Weekly Presentation')
        p.font.size = Pt(30)
        p.font.color.rgb = RED
        p.font.bold = True
        p.font.name = 'Calibri'
        p.alignment = PP_ALIGN.CENTER

        # Photo on left — pill-shaped.
        # Optional 3pt score-color ring (prev-month) from data dict; falls
        # back to the legacy 2pt #BFBFBF grey border when absent/null.
        photo_w = Inches(3.8)
        photo_h = Inches(4.5)
        photo_left = Inches(0.55)
        photo_top = Inches(1.5)
        _add_rounded_photo(
            slide, data.get('photo', ''), photo_left, photo_top, photo_w, photo_h,
            ring_color_hex=data.get('photo_ring_color'), ring_pt=6,
            crop_x=data.get('photo_crop_x'),
            crop_y=data.get('photo_crop_y'),
            crop_zoom=data.get('photo_crop_zoom'),
        )

        # ── Right column — 4 stacked fields, no-overlap layout ──
        # Field        Top     Height  Base  Floor  Color       Weight
        # Name         1.55    0.95    44pt  20pt   RED         Bold     (unchanged)
        # Category     2.60    1.10    40pt  18pt   BLACK       Bold
        # Company      3.75    1.30    48pt  20pt   RED         Bold
        # Next Pres.   5.10    0.85    20pt  14pt   NEXT_GRAY   Regular  (unchanged)
        # SAFE_BOTTOM check: Next Pres bottom = 5.10 + 0.85 = 5.95" < 6.31" ✓
        # Post-deploy fix #3: category/company/next-presenter boxes were
        # overflowing into the next field when the dynamic font happened to
        # wrap a long string to two lines (boxes were 0.70/0.80/0.70" tall,
        # MSO_ANCHOR.TOP). Changes:
        #   • Increase those three box heights to fit a worst-case 2-line wrap.
        #   • Switch their vertical_anchor to MIDDLE so the wrapped text stays
        #     centred in its band rather than top-anchoring and bleeding down.
        #   • Lower font caps (cat 36→30, co 30→26, np 24→20) so wraps are
        #     less likely in the first place for typical Kronos strings.
        # The Name box is unchanged (user feedback: "Name and header are
        # perfect size and placement").
        COL_LEFT = Inches(4.7)
        COL_W = Inches(8.3)

        # Name — RED, bold, Calibri (56 → 24) [C6: was 44 → 20]
        # Anchored TOP — user feedback: "Name and header are perfect size and
        # placement". The Name box keeps its original C6 layout untouched.
        name = data.get('name', '')
        if name:
            name_box = slide.shapes.add_textbox(
                left=int(COL_LEFT), top=int(Inches(1.55)),
                width=int(COL_W), height=int(Inches(0.95)),
            )
            tf = name_box.text_frame
            _set_text_frame_defaults(tf, anchor=MSO_ANCHOR.TOP)
            p = tf.paragraphs[0]
            p.text = name
            # C38: tightened fit-ladder so long names don't wrap to 2 lines
            # within the 0.95" name-band height. 18-char names cap at 38pt
            # (was 56pt). Short names (≤16 chars) still hit 44pt.
            p.font.size = fit_font_size(
                name, 44,
                [(16, 44), (20, 38), (26, 32), (35, 28), (50, 24), (70, 22), (90, 20)],
            )
            p.font.color.rgb = RED
            p.font.bold = True
            p.font.name = 'Calibri'
            p.alignment = PP_ALIGN.LEFT

        # Category / Business Type — BLACK, bold, Calibri (40 → 18)
        # R16: max 30→40pt, height 0.95"→1.10" to fit worst-case 2-line wrap.
        # Top stays at 2.60".
        biz_type = data.get('business_type', '')
        if biz_type:
            short_biz = biz_type.split('>')[-1].strip() if '>' in biz_type else biz_type
            biz_box = slide.shapes.add_textbox(
                left=int(COL_LEFT), top=int(Inches(2.60)),
                width=int(COL_W), height=int(Inches(1.10)),
            )
            tf = biz_box.text_frame
            _set_text_frame_defaults(tf)
            p = tf.paragraphs[0]
            p.text = short_biz
            p.font.size = fit_font_size(
                short_biz, 40,
                [(28, 40), (40, 34), (54, 28), (68, 24), (80, 22), (94, 20), (110, 18)],
            )
            p.font.color.rgb = BLACK
            p.font.bold = True
            p.font.name = 'Calibri'
            p.alignment = PP_ALIGN.LEFT

        # Company — RED, bold, Calibri (48 → 20)
        # R16: max 26→48pt, bold False→True, top 3.60"→3.75" (category bottom
        # 3.70" + 0.05" gap), height 1.0"→1.30".
        company = data.get('company', '')
        if company:
            comp_box = slide.shapes.add_textbox(
                left=int(COL_LEFT), top=int(Inches(3.75)),
                width=int(COL_W), height=int(Inches(1.30)),
            )
            tf = comp_box.text_frame
            _set_text_frame_defaults(tf)
            p = tf.paragraphs[0]
            p.text = company
            p.font.size = fit_font_size(
                company, 48,
                [(24, 48), (36, 40), (48, 34), (60, 28), (72, 24), (86, 22), (100, 20)],
            )
            p.font.color.rgb = RED
            p.font.bold = True
            p.font.name = 'Calibri'
            p.alignment = PP_ALIGN.LEFT

        # Next Presenter — NEXT_GRAY, regular, Calibri (20 → 14)
        # Fix #3: max 24→20pt, height 0.70"→0.85", anchor MIDDLE. Top shifts
        # 4.30"→4.65" to absorb company box height growth.
        next_pres = data.get('next_presenter', '')
        if next_pres:
            full_next = f"Next Presenter \u2013 {next_pres}"
            next_box = slide.shapes.add_textbox(
                left=int(COL_LEFT), top=int(Inches(5.10)),
                width=int(COL_W), height=int(Inches(0.85)),
            )
            tf = next_box.text_frame
            _set_text_frame_defaults(tf)
            p = tf.paragraphs[0]
            p.text = full_next
            p.font.size = fit_font_size(
                full_next, 20,
                [(30, 20), (40, 18), (55, 17), (70, 16), (90, 15), (120, 14)],
            )
            p.font.color.rgb = NEXT_GRAY
            p.font.bold = False
            p.font.name = 'Calibri'
            p.alignment = PP_ALIGN.LEFT

        # Countdown badge — only added when showTimer is explicitly enabled
        timer_w = Inches(1.3)
        timer_h = Inches(1.3)
        timer_left = Inches(10.2)
        timer_top = SLIDE_H - timer_h
        if data.get('show_timer') or data.get('showTimer'):
            _add_countdown_badge(slide, timer, timer_left, timer_top, timer_w, timer_h,
                                 audio_mode='silent', audio_file=audio_file)

    return slide


def _build_fff_slide(prs, data):
    """
    C19: Fastest Finger First — renders via single_person template in
    MEMBER_NAME mode (photo + name only, no role/subtitle/company).
    The slide title 'Fastest Finger First' is passed via the 'title' key.
    Next presenter line reuses the standard R&T next_presenter helper.
    """
    from templates_person import build_single_person_slide

    # Build single_person data — MEMBER_NAME mode means NO role/subtitle/company.
    # Passing only title, name, photo gives the clean centred-name layout.
    sp_data = {
        'title': data.get('title', 'Fastest Finger First'),
        'name': data.get('name', ''),
        'photo': data.get('photo', ''),
        # MEMBER_NAME mode: deliberately omit role, subtitle, company, category
        # so the single_person template renders name + photo only.
    }
    # C37: shift the legacy bottom-weighted name UP from 4.62" to 4.05" so it
    # clears the Next-Presenter overlay (top=4.30" h=0.70") added below.
    # 4.05" + 0.60" height = 4.65" bottom <= 4.30" overlay top is impossible,
    # so we use 4.05" for the top to put the name's bottom at 4.65"... actually
    # 4.05 + 0.60 = 4.65 still overlaps 4.30. Use a tighter top so name sits
    # ABOVE the overlay: name_top=3.65 puts bottom at 4.25 <= 4.30 overlay top.
    slide = build_single_person_slide(prs, sp_data, name_top=3.65)

    # Overlay the next_presenter line on the slide (same style as R&T photo mode).
    # Reuse the standard bottom-bar colour and font used in R&T and weekly slides.
    next_pres = data.get('next_presenter', '')
    if next_pres and slide is not None:
        full_next = f'Next Presenter – {next_pres}'
        COL_LEFT = Inches(5.0)
        COL_W = Inches(7.5)
        next_box = slide.shapes.add_textbox(
            left=int(COL_LEFT), top=int(Inches(4.30)),
            width=int(COL_W), height=int(Inches(0.70)),
        )
        tf = next_box.text_frame
        tf.word_wrap = True
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = tf.paragraphs[0]
        p.text = full_next
        p.font.size = Pt(18)
        p.font.color.rgb = NEXT_GRAY
        p.font.bold = False
        p.font.name = 'Calibri'
        p.alignment = PP_ALIGN.LEFT

    return slide


def build_referrals_testimonials_slide(prs, data=None):
    """
    Member Referrals & Testimonials slide -- extends weekly_presentation
    with three stat boxes (this week from Slips Audit): Referrals, 1-2-1s, CEUs.

    data: {
        'name': 'Gaurang Shah',
        'business_type': 'Finance',
        'company': 'Acme Corp',
        'photo': '...',
        'video_path': '' (optional),
        'timer': 15,
        'next_presenter': 'Ravi Patel',
        'referrals': '3',
        'one_to_ones': '2',
        'ceus': '1',
    }
    """
    data = data or {}

    # R11 M38: Fastest Finger First cards are interleaved into the R&T _cards
    # array (Round 4 M9). They share the R&T PHOTO MODE per-card geometry
    # exactly so visual rhythm matches — only Category, Company and Stats are
    # omitted. Detection: explicit __unit=='fff' marker injected upstream.
    is_fff = data.get('__unit') == 'fff'

    if is_fff:
        # Force PHOTO MODE (no countdown video, no intro media path) so FFF
        # always renders via the same per-card geometry as photo-mode R&T.
        timer = 0
        video_path = ''
        has_video = False
    else:
        timer = int(data.get('timer', 15))
        intro_path = _resolve_intro(data, timer)
        video_path = intro_path or data.get('video_path', '')
        _is_url = video_path and (video_path.startswith('http://') or video_path.startswith('https://'))
        has_video = video_path and not _is_url and os.path.exists(video_path)

    # --- helper to draw one stat box ---
    def _draw_stat_box(slide, left, top, width, height, value, label):
        # Transparent background (no fill, no border)
        bg = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            left=int(left), top=int(top),
            width=int(width), height=int(height),
        )
        bg.fill.background()          # transparent
        bg.line.fill.background()     # no border

        # Value text
        val_box = slide.shapes.add_textbox(
            left=int(left), top=int(top + Inches(0.06)),
            width=int(width), height=int(Inches(0.55)),
        )
        tf = val_box.text_frame
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = tf.paragraphs[0]
        p.text = str(value) if value is not None and value != '' else '\u2014'
        p.font.size = Pt(38)
        p.font.color.rgb = RED
        p.font.bold = True
        p.font.name = 'Calibri'
        p.alignment = PP_ALIGN.CENTER

        # Label text
        lbl_box = slide.shapes.add_textbox(
            left=int(left), top=int(top + Inches(0.6)),
            width=int(width), height=int(Inches(0.32)),
        )
        tf2 = lbl_box.text_frame
        p2 = tf2.paragraphs[0]
        p2.text = label
        p2.font.size = Pt(14)
        p2.font.color.rgb = DARK_GRAY
        p2.font.name = 'Calibri'
        p2.font.bold = False
        p2.alignment = PP_ALIGN.CENTER

    slide = prs.slides.add_slide(prs.slide_layouts[11])

    if has_video:
        # === VIDEO MODE -- same as weekly_presentation but with stats in left panel ===
        LEFT_W = Inches(5.0)
        BOTTOM_H = Inches(0.85)

        # Left panel background
        panel = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE,
            left=0, top=0,
            width=int(LEFT_W), height=int(SLIDE_H),
        )
        panel.fill.solid()
        panel.fill.fore_color.rgb = RGBColor(0xF7, 0xF7, 0xF7)
        panel.line.fill.background()

        # BNI logo
        if data.get('_is_kronos_chapter', True) and os.path.exists(BNI_LOGO):
            logo_w = Inches(2.2)
            logo_h = Inches(1.0)
            slide.shapes.add_picture(
                BNI_LOGO,
                left=int((LEFT_W - logo_w) / 2),
                top=int(Inches(0.15)),
                width=logo_w, height=logo_h,
            )

        # Member photo
        photo_w = Inches(2.8)
        photo_h = Inches(2.5)
        photo_left = int((LEFT_W - photo_w) / 2)
        photo_top = int(Inches(1.25))
        photo_path = data.get('photo', '')
        if photo_path and os.path.exists(photo_path):
            slide.shapes.add_picture(photo_path, left=photo_left, top=photo_top, width=photo_w, height=photo_h)
        else:
            ph = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, left=photo_left, top=photo_top, width=int(photo_w), height=int(photo_h))
            ph.fill.solid()
            ph.fill.fore_color.rgb = RGBColor(0xCC, 0xCC, 0xCC)
            ph.line.fill.background()

        # Member name
        name = data.get('name', '')
        if name:
            name_size = Pt(20) if len(name) <= 18 else Pt(16) if len(name) <= 24 else Pt(13)
            name_box = slide.shapes.add_textbox(
                left=int(Inches(0.1)), top=int(Inches(3.85)),
                width=int(LEFT_W - Inches(0.2)), height=int(Inches(0.5)),
            )
            tf = name_box.text_frame
            tf.word_wrap = True
            p = tf.paragraphs[0]
            p.text = name
            p.font.size = name_size
            p.font.color.rgb = RED
            p.font.bold = True
            p.alignment = PP_ALIGN.CENTER

        # Company
        company = data.get('company', '')
        if company:
            comp_box = slide.shapes.add_textbox(
                left=int(Inches(0.1)), top=int(Inches(4.4)),
                width=int(LEFT_W - Inches(0.2)), height=int(Inches(0.4)),
            )
            tf = comp_box.text_frame
            tf.word_wrap = True
            p = tf.paragraphs[0]
            p.text = company
            p.font.size = Pt(11)
            p.font.color.rgb = DARK_GRAY
            p.alignment = PP_ALIGN.CENTER

        # Stat boxes -- 3 across in left panel
        stat_data = [
            (data.get('referrals', '\u2014'), 'Referrals'),
            (data.get('one_to_ones', '\u2014'), '1-2-1s'),
            (data.get('ceus', '\u2014'), 'CEUs'),
        ]
        box_w = Inches(1.5)
        box_h = Inches(0.95)
        box_top = Inches(4.9)
        total_w = 3 * box_w + 2 * Inches(0.05)
        box_start_x = (LEFT_W - total_w) / 2
        for i, (val, lbl) in enumerate(stat_data):
            bx = box_start_x + i * (box_w + Inches(0.05))
            _draw_stat_box(slide, bx, box_top, box_w, box_h, val, lbl)

        # Category label
        biz_type = data.get('business_type', '')
        if biz_type:
            short_cat = biz_type.split('>')[-1].strip() if '>' in biz_type else biz_type
            cat_label_h = Inches(0.45)
            cat_label_top = int(SLIDE_H - cat_label_h - Inches(0.08))
            cat_bg = slide.shapes.add_shape(
                MSO_SHAPE.RECTANGLE,
                left=int(Inches(0.1)), top=cat_label_top,
                width=int(LEFT_W - Inches(0.2)), height=int(cat_label_h),
            )
            cat_bg.fill.solid()
            cat_bg.fill.fore_color.rgb = RED
            cat_bg.line.fill.background()
            cat_box = slide.shapes.add_textbox(
                left=int(Inches(0.1)), top=cat_label_top,
                width=int(LEFT_W - Inches(0.2)), height=int(cat_label_h),
            )
            tf = cat_box.text_frame
            tf.vertical_anchor = MSO_ANCHOR.MIDDLE
            p = tf.paragraphs[0]
            p.text = f"Category:  {short_cat}"
            p.font.size = Pt(12)
            p.font.color.rgb = WHITE
            p.font.bold = True
            p.alignment = PP_ALIGN.CENTER

        # Video fills right panel
        vid_left = int(LEFT_W)
        vid_w = int(SLIDE_W - LEFT_W)
        vid_h = int(SLIDE_H - BOTTOM_H)
        _add_video_with_black_bg(slide, video_path, vid_left, 0, vid_w, vid_h, autoplay=True)

        # Bottom bar
        bottom_top = int(SLIDE_H - BOTTOM_H)
        red_bar = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE,
            left=int(LEFT_W), top=bottom_top,
            width=int(SLIDE_W - LEFT_W), height=int(BOTTOM_H),
        )
        red_bar.fill.solid()
        red_bar.fill.fore_color.rgb = RED
        red_bar.line.fill.background()

        timer_w = Inches(0.75)
        timer_h = Inches(0.65)
        timer_left = int(SLIDE_W - timer_w - Inches(0.2))
        timer_top = int(bottom_top + (BOTTOM_H - timer_h) / 2)
        # M36: R&T countdown is SILENT (must not interrupt presenter audio).
        if data.get('show_timer') or data.get('showTimer'):
            _add_countdown_badge(slide, timer, timer_left, timer_top, timer_w, timer_h, audio_mode='silent')

        next_pres = data.get('next_presenter', '')
        if next_pres:
            next_box = slide.shapes.add_textbox(
                left=int(LEFT_W), top=bottom_top,
                width=int(SLIDE_W - LEFT_W - timer_w - Inches(0.4)), height=int(BOTTOM_H),
            )
            tf = next_box.text_frame
            tf.vertical_anchor = MSO_ANCHOR.MIDDLE
            p = tf.paragraphs[0]
            p.text = f"Next Presenter \u2013 {next_pres}"
            p.font.size = Pt(18)
            p.font.color.rgb = WHITE
            p.font.bold = True
            p.alignment = PP_ALIGN.CENTER

    else:
        # === PHOTO MODE — photo left, name/business center, stats right ===

        def _set_text_frame_defaults(tf):
            tf.word_wrap = True
            tf.vertical_anchor = MSO_ANCHOR.TOP
            tf.margin_left = 0
            tf.margin_right = 0
            tf.margin_top = 0
            tf.margin_bottom = 0

        # Title — centered RED bold, vertically centered in banner band (0.27"–1.21").
        txBox = slide.shapes.add_textbox(
            left=Inches(3.0), top=Inches(0.27),
            width=Inches(7.0), height=Inches(0.94),
        )
        tf = txBox.text_frame
        _set_text_frame_defaults(tf)             # zeros margins (R&T version sets TOP)
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE   # override: center in banner band
        p = tf.paragraphs[0]
        p.text = data.get('title', 'Referrals & Testimonials')
        p.font.size = Pt(30)
        p.font.color.rgb = RED
        p.font.bold = True
        p.font.name = 'Calibri'
        p.alignment = PP_ALIGN.CENTER

        # Photo on left — pill-shaped.
        # Optional 3pt score-color ring (prev-month) from data dict; falls
        # back to the legacy 2pt #BFBFBF grey border when absent/null.
        photo_w = Inches(3.8)
        photo_h = Inches(4.5)
        photo_left = Inches(0.55)
        photo_top = Inches(1.5)
        _add_rounded_photo(
            slide, data.get('photo', ''), photo_left, photo_top, photo_w, photo_h,
            ring_color_hex=data.get('photo_ring_color'), ring_pt=6,
            crop_x=data.get('photo_crop_x'),
            crop_y=data.get('photo_crop_y'),
            crop_zoom=data.get('photo_crop_zoom'),
        )

        # ── Right column — 4 stacked fields, no-overlap layout ──
        # Same spec as build_weekly_presentation_slide PHOTO MODE.
        COL_LEFT = Inches(5.0)
        # COL_W narrowed to 4.0" so text at left=5.0" extends to 9.0", leaving
        # 0.3" gap before stat column at 9.3". Prevents text box from visually
        # colliding with stats when long company or category names wrap.
        COL_W = Inches(4.0)
        STAT_LEFT = Inches(9.3)
        STAT_W = Inches(3.0)

        # Name — RED, bold, Calibri (44 → 20)
        name = data.get('name', '')
        if name:
            name_box = slide.shapes.add_textbox(
                left=int(COL_LEFT), top=int(Inches(1.55)),
                width=int(COL_W), height=int(Inches(0.95)),
            )
            tf = name_box.text_frame
            _set_text_frame_defaults(tf)
            p = tf.paragraphs[0]
            p.text = name
            # C38: tightened fit-ladder for the 4.0"-wide R&T name frame so
            # 14-18 char names (e.g. "Abhishek Mandhania") shrink to 32pt
            # rather than 38pt (which overflowed the narrowed column).
            p.font.size = fit_font_size(
                name, 44,
                [(12, 44), (14, 38), (18, 32), (24, 28), (30, 24), (50, 20), (80, 18)],
            )
            p.font.color.rgb = RED
            p.font.bold = True
            p.font.name = 'Calibri'
            p.alignment = PP_ALIGN.LEFT

        # Category / Business Type — BLACK, bold, Calibri (28 → 14)
        # R11 M38: FFF cards intentionally omit Category.
        biz_type = data.get('business_type', '')
        if biz_type and not is_fff:
            short_biz = biz_type.split('>')[-1].strip() if '>' in biz_type else biz_type
            biz_box = slide.shapes.add_textbox(
                left=int(COL_LEFT), top=int(Inches(2.60)),
                width=int(COL_W), height=int(Inches(0.90)),
            )
            tf = biz_box.text_frame
            _set_text_frame_defaults(tf)
            p = tf.paragraphs[0]
            p.text = short_biz
            # 2026-06-23: tightened top tier so 13-16 char categories like "Home
            # Automation" (15 chars, 40pt bold wraps to 2 lines in the 4.0" column)
            # drop to 34pt and fit on one line. Bold Calibri's per-char width at
            # 40pt is closer to 0.27" than the 0.22" the previous ladder assumed,
            # so the old (16, 40) threshold was too generous for borderline cases.
            p.font.size = fit_font_size(
                short_biz, 40,
                [(12, 40), (20, 34), (28, 28), (38, 24), (52, 20), (66, 18), (84, 16)],
            )
            p.font.color.rgb = BLACK
            p.font.bold = True
            p.font.name = 'Calibri'
            p.alignment = PP_ALIGN.LEFT

        # Company — RED, regular, Calibri (24 → 14)
        # R11 M38: FFF cards intentionally omit Company.
        company = data.get('company', '')
        if company and not is_fff:
            comp_box = slide.shapes.add_textbox(
                left=int(COL_LEFT), top=int(Inches(3.55)),
                width=int(COL_W), height=int(Inches(1.10)),
            )
            tf = comp_box.text_frame
            _set_text_frame_defaults(tf)
            p = tf.paragraphs[0]
            p.text = company
            # 2026-06-23: tightened top tier so 11-13 char companies like "Dream
            # Motors" (12 chars, 48pt bold wraps to 2 lines in the 4.0" column)
            # drop to 40pt and fit on one line. Same bold-Calibri-width concern
            # as Category — at 48pt + bold + wide-character words, the previous
            # (13, 48) threshold caused the bottom of wrapped text to bleed into
            # the Next Presenter row below.
            p.font.size = fit_font_size(
                company, 48,
                [(10, 48), (16, 40), (24, 34), (34, 28), (46, 24), (60, 20), (76, 18)],
            )
            p.font.color.rgb = RED
            p.font.bold = True
            p.font.name = 'Calibri'
            p.alignment = PP_ALIGN.LEFT

        # Next Presenter — NEXT_GRAY, regular, Calibri (20 → 12)
        next_pres = data.get('next_presenter', '')
        if next_pres:
            full_next = f"Next Presenter \u2013 {next_pres}"
            next_box = slide.shapes.add_textbox(
                left=int(COL_LEFT), top=int(Inches(4.70)),
                width=int(COL_W), height=int(Inches(0.70)),
            )
            tf = next_box.text_frame
            _set_text_frame_defaults(tf)
            p = tf.paragraphs[0]
            p.text = full_next
            p.font.size = fit_font_size(
                full_next, 20,
                [(22, 20), (30, 18), (45, 16), (60, 14), (80, 13), (100, 12)],
            )
            p.font.color.rgb = NEXT_GRAY
            p.font.bold = False
            p.font.name = 'Calibri'
            p.alignment = PP_ALIGN.LEFT

        # Stats stacked vertically on the right column
        # R11 M38: FFF cards intentionally omit the Stats column.
        if not is_fff:
            stat_data = [
                (data.get('referrals', '\u2014'), 'Referrals'),
                (data.get('one_to_ones', '\u2014'), '1-2-1s'),
                (data.get('ceus', '\u2014'), 'CEUs'),
            ]
            box_w = STAT_W
            box_h = Inches(1.15)
            box_gap = Inches(0.15)
            box_start_top = Inches(1.5)
            for i, (val, lbl) in enumerate(stat_data):
                bx_top = box_start_top + i * (box_h + box_gap)
                _draw_stat_box(slide, STAT_LEFT, bx_top, box_w, box_h, val, lbl)

            # Countdown badge — very bottom, between LT19 logo and right edge.
            # FFF cards skip the timer (no presentation countdown).
            # M36: R&T countdown is SILENT (must not interrupt presenter audio).
            timer_w = Inches(1.3)
            timer_h = Inches(1.3)
            timer_left = Inches(10.2)
            timer_top = SLIDE_H - timer_h
            if data.get('show_timer') or data.get('showTimer'):
                _add_countdown_badge(slide, timer, timer_left, timer_top, timer_w, timer_h, audio_mode='silent')

    return slide
