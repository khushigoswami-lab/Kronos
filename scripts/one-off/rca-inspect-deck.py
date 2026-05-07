"""RCA inspection: enumerate all slides + targeted checks for known issues."""
from pptx import Presentation
import sys, os, json

deck_path = sys.argv[1] if len(sys.argv) > 1 else "/app/static/downloads/BNI_Kronos_Meeting_e96d5849.pptx"
prs = Presentation(deck_path)
total = len(prs.slides)
print(f"DECK: {deck_path}")
print(f"TOTAL SLIDES: {total}")
print()


def all_text(slide):
    out = []
    for shape in slide.shapes:
        if shape.has_text_frame:
            for p in shape.text_frame.paragraphs:
                t = "".join(r.text for r in p.runs).strip()
                if t:
                    out.append(t)
    return out


def title_text(slide):
    """Extract title-ish text: prefer placeholder idx 0, else first text."""
    title = ""
    for shape in slide.shapes:
        if hasattr(shape, "is_placeholder") and shape.is_placeholder and shape.has_text_frame:
            try:
                if shape.placeholder_format.idx == 0:
                    title = shape.text_frame.text.strip()
                    break
            except Exception:
                pass
    if not title:
        ts = all_text(slide)
        title = ts[0] if ts else ""
    return title


def has_video(slide):
    # python-pptx: media shapes have shape_type == 16 (MEDIA) for embedded video
    # Also check XML for p:vid or videoFile relations
    from pptx.enum.shapes import MSO_SHAPE_TYPE
    for shape in slide.shapes:
        try:
            if shape.shape_type == MSO_SHAPE_TYPE.MEDIA:
                return True
        except Exception:
            pass
    # XML fallback: search for p:vid or video relations
    xml = slide.element.xml
    if "<p:vid" in xml or "videoFile" in xml or "media" in xml:
        # crude — could be false-positive on alt text. but enough as signal.
        if "<p:vid" in xml or "videoFile" in xml:
            return True
    return False


def image_count(slide):
    cnt = 0
    for shape in slide.shapes:
        if shape.shape_type == 13:  # PICTURE
            cnt += 1
    return cnt


# ---- Full enumeration ----
print("=" * 100)
print("FULL SLIDE LISTING")
print("=" * 100)
slides_data = []
for i, slide in enumerate(prs.slides, start=1):
    layout = slide.slide_layout.name
    ts = all_text(slide)
    title = title_text(slide)
    nimg = image_count(slide)
    nvid = has_video(slide)
    slides_data.append({
        "n": i,
        "layout": layout,
        "title": title,
        "all_text": ts,
        "imgs": nimg,
        "video": nvid,
    })
    title_disp = (title[:70]).replace("\n", " | ")
    flags = []
    if nvid:
        flags.append("VIDEO")
    if nimg:
        flags.append(f"img={nimg}")
    flagstr = " [" + ",".join(flags) + "]" if flags else ""
    print(f"#{i:3d} | {layout[:28]:28s} | {title_disp}{flagstr}")

print()
print("=" * 100)
print("TARGETED CHECKS")
print("=" * 100)

# 1) President Announcement
print("\n--- President Announcement slides ---")
pa_count = 0
for s in slides_data:
    matches = [t for t in s["all_text"] if "President" in t or "Announcement" in t]
    if matches:
        pa_count += 1
        print(f"  #{s['n']:3d}: title='{s['title']}'  texts={s['all_text'][:6]}")
print(f"  TOTAL President-related slides: {pa_count}")

# 2) Title Sponsor
print("\n--- Title Sponsor slides ---")
for s in slides_data:
    if any("Title Sponsor" in t for t in s["all_text"]):
        print(f"  #{s['n']:3d}: title='{s['title']}'  texts={s['all_text']}  video={s['video']}")

# 3) Silver Sponsor cards + videos
print("\n--- Silver Sponsor slides (any text containing 'Silver Sponsor') ---")
for s in slides_data:
    if any("Silver Sponsor" in t for t in s["all_text"]):
        print(f"  #{s['n']:3d}: title='{s['title']}'  layout={s['layout']}  video={s['video']}  imgs={s['imgs']}  texts={s['all_text'][:5]}")

# 4) All slides with video
print("\n--- All slides containing video ---")
for s in slides_data:
    if s["video"]:
        print(f"  #{s['n']:3d}: title='{s['title']}'  layout={s['layout']}  texts={s['all_text'][:4]}")

# 5) Recognition slides: Extended LT, Silver Club, Vilfredo, Double Diamond
print("\n--- Recognition / club slides ---")
KEYS = ["Extended LT", "Extended Leadership", "Silver Club", "Vilfredo", "Double Diamond", "Diamonds", "Beyond Karat"]
for s in slides_data:
    for key in KEYS:
        if any(key in t for t in s["all_text"]):
            print(f"  #{s['n']:3d}: title='{s['title']}'  match='{key}'  texts={s['all_text'][:6]}")
            break

# 6) Slides surrounding recognition slides — print 2 before & 2 after each
print("\n--- Surrounding context (+/-2) for recognition slides ---")
recog_positions = []
for s in slides_data:
    for key in ["Extended LT", "Extended Leadership", "Silver Club", "Vilfredo", "Double Diamond"]:
        if any(key in t for t in s["all_text"]):
            recog_positions.append((s["n"], key))
            break
for pos, key in recog_positions:
    print(f"\n  Around slide #{pos} ({key}):")
    for j in range(max(1, pos - 2), min(total + 1, pos + 3)):
        sd = slides_data[j - 1]
        marker = "  <-- THIS" if j == pos else ""
        print(f"    #{j:3d}: title='{sd['title'][:60]}'{marker}")
