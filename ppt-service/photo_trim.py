"""Detect and trim thin red rounded frames that are baked into member photo pixels (R5 item 11).

Some members uploaded a JPEG/PNG that already carries a thin red rounded frame drawn into the image itself.
In LT20 rect mode the portrait is a plain rectangle, so the frame (and its rounded corners) shows as a red
border inside the status ring and "looks very bad".  At deck-build time the renderer asks
``baked_frame_inset`` how many pixels to crop off EVERY side of the source image; the usual cover crop is then
computed on the remaining area.  Stored files are never modified.

Detection is deliberately conservative (a false positive would cut a real photo):

* Full frame: a thin, continuous, strongly saturated red band hugging ALL FOUR edges (it must start at the
  very edge and be no thicker than ``MAX_BAND``), at a consistent thickness on the four sides, with non-red
  pixels immediately inside it on every side.
* Corner sliver: the same frame after the member cropped part of it away leaves only a thin red arc in one or
  more extreme corners.  It counts only when ALL the red in that corner is a thin stroke (an erosion by
  ``STROKE_ERODE`` removes it), confined to the extreme corner triangle and touching the corner itself.
  A person in red clothing, a red background or a red object is a blob or lies along one edge, never both.

Only PIL is used (no numpy) so the service image needs no new dependency.
"""
import os
from PIL import Image, ImageChops, ImageDraw, ImageFilter

# Red mask: strongly saturated red (JPEG and anti-aliasing tolerant).
RED_MIN = 120
RED_OVER_GREEN = 70
RED_OVER_BLUE = 50

# Full-frame band geometry, as fractions of the short side.
MAX_BAND = 0.04          # thickest band that counts as a "thin" frame
MAX_BAND_START = 0.02    # the band must begin this close to the edge (at least 2 px)
SIDE_SPAN = (0.2, 0.8)   # the middle 60 % of a side is measured (corners are rounded)
LINE_FILL = 0.75         # a band line counts when this share of the side span is red
BAND_CONSISTENCY = 2.5   # thickest side / thinnest side
# Corner geometry.
CORNER_PATCH = 0.12      # corner patch checked after cropping, fraction of the short side
CORNER_TRIANGLE = 0.09   # a sliver must sit inside this extreme-corner triangle
STROKE_ERODE = 0.04      # a stroke thinner than this fraction of the short side vanishes when eroded
SLIVER_MIN_PX = 3
CROP_LIMIT = 0.07        # never crop more than this fraction of the short side per side
FALLBACK_RADIUS = 0.044  # measured corner radius of the frames (about 4.2-4.4 % of the short side)
MIN_SIDE = 40

_cache = {}


def _red_mask(image):
    """'L' mask, 255 where the pixel is strongly red (and not transparent)."""
    rgba = image.convert('RGBA')
    r, g, b, a = rgba.split()
    mask = ImageChops.multiply(
        r.point(lambda v: 255 if v > RED_MIN else 0),
        ImageChops.subtract(r, g).point(lambda v: 255 if v > RED_OVER_GREEN else 0),
    )
    mask = ImageChops.multiply(mask, ImageChops.subtract(r, b).point(lambda v: 255 if v > RED_OVER_BLUE else 0))
    return ImageChops.multiply(mask, a.point(lambda v: 255 if v > 200 else 0))


def _line_means(mask, side, dmax):
    """Mean red share of the first ``dmax`` lines from one edge, over the middle part of the side."""
    w, h = mask.size
    lo, hi = SIDE_SPAN
    if side == 0:      # top
        strip = mask.crop((int(w * lo), 0, int(w * hi), dmax)).resize((1, dmax), Image.BOX)
        return [strip.getpixel((0, i)) / 255.0 for i in range(dmax)]
    if side == 1:      # bottom
        strip = mask.crop((int(w * lo), h - dmax, int(w * hi), h)).resize((1, dmax), Image.BOX)
        return [strip.getpixel((0, dmax - 1 - i)) / 255.0 for i in range(dmax)]
    if side == 2:      # left
        strip = mask.crop((0, int(h * lo), dmax, int(h * hi))).resize((dmax, 1), Image.BOX)
        return [strip.getpixel((i, 0)) / 255.0 for i in range(dmax)]
    strip = mask.crop((w - dmax, int(h * lo), w, int(h * hi))).resize((dmax, 1), Image.BOX)   # right
    return [strip.getpixel((dmax - 1 - i, 0)) / 255.0 for i in range(dmax)]


def _band(means, max_start):
    """``(start, end)`` depth (inclusive) of the red band that begins within ``max_start`` of the edge, else None."""
    start = None
    end = None
    for d, v in enumerate(means):
        if v >= LINE_FILL:
            if start is None:
                if d > max_start:
                    return None
                start = d
            end = d
        elif start is not None:
            return start, end
        elif d > max_start:
            return None
    return None


def _corner_patches(mask, d, patch):
    """Red pixel count in the four corner patches of the window inset by ``d`` on every side."""
    w, h = mask.size
    x0, y0, x1, y1 = d, d, w - d, h - d
    boxes = ((x0, y0, x0 + patch, y0 + patch), (x1 - patch, y0, x1, y0 + patch),
             (x0, y1 - patch, x0 + patch, y1), (x1 - patch, y1 - patch, x1, y1))
    return [mask.crop(b).histogram()[255] for b in boxes]


def _clean_inset(mask, start, mn, limit):
    """Smallest inset in ``[start, limit]`` whose four window corners hold at most one red pixel, else None."""
    patch = max(6, int(mn * CORNER_PATCH))
    d = start
    while d <= limit:
        if all(c <= 1 for c in _corner_patches(mask, d, patch)):
            return d
        d += 1
    return None


def _full_frame_inset(mask, mn):
    dmax = max(4, int(mn * MAX_BAND * 2))
    max_start = max(2, int(mn * MAX_BAND_START))
    bands = [_band(_line_means(mask, side, dmax), max_start) for side in range(4)]
    missing = [i for i, b in enumerate(bands) if b is None]
    if len(missing) == 1:
        # The band may run into red clothing on one side, so its end cannot be measured.  Accept only when the
        # other three sides are clean bands and this side is solid red over their (thickest) thickness.
        side = missing[0]
        others = [b for b in bands if b is not None]
        depth = max(e for _, e in others) + 1
        means = _line_means(mask, side, dmax)
        if len(means) >= depth and all(v >= LINE_FILL for v in means[:depth]):
            bands[side] = (0, depth - 1)
    if any(b is None for b in bands):
        return 0
    thickness = [e - s + 1 for s, e in bands]
    if max(e for _, e in bands) > mn * MAX_BAND:
        return 0
    if max(thickness) > BAND_CONSISTENCY * min(thickness):
        return 0
    first_clean = max(e for _, e in bands) + 1
    limit = max(first_clean, int(mn * CROP_LIMIT))
    d = _clean_inset(mask, first_clean, mn, limit)
    if d is None:
        d = max(first_clean, int(round(FALLBACK_RADIUS * mn)))
    return d + max(2, int(round(mn * 0.006)))


def _touches_both_edges(blk, tri):
    return bool(blk.crop((0, 0, tri, 1)).getbbox()) and bool(blk.crop((0, 0, 1, tri)).getbbox())


def _runs(values):
    runs = 0
    previous = 0
    for v in values:
        if v and not previous:
            runs += 1
        previous = v
    return runs


def _single_stroke(blk, tri):
    """True when every row and column of the triangle area holds at most one run of red pixels."""
    area = blk.crop((0, 0, tri, tri))
    data = area.tobytes()
    for y in range(tri):
        if _runs(data[y * tri:(y + 1) * tri]) > 1:
            return False
    for x in range(tri):
        if _runs(data[x::tri]) > 1:
            return False
    return True


def _corner_sliver_inset(mask, mn):
    """Inset that removes a thin red arc left in image corners by a cropped frame, or 0."""
    w, h = mask.size
    tri = max(8, int(round(CORNER_TRIANGLE * mn)))
    patch = max(tri + 2, int(mn * CORNER_PATCH))
    erode = max(3, int(round(STROKE_ERODE * mn)))
    erode += 1 - erode % 2
    outside = Image.new('L', (patch, patch), 0)
    ImageDraw.Draw(outside).polygon([(tri, 0), (patch, 0), (patch, patch), (0, patch), (0, tri)], fill=255)
    outside = outside.point(lambda v: 255 if v else 0)
    need = 0
    for corner in range(4):
        box = ((0, 0, patch, patch), (w - patch, 0, w, patch), (0, h - patch, patch, h), (w - patch, h - patch, w, h))[corner]
        blk = mask.crop(box)
        if corner in (1, 3):
            blk = blk.transpose(Image.FLIP_LEFT_RIGHT)
        if corner in (2, 3):
            blk = blk.transpose(Image.FLIP_TOP_BOTTOM)
        count = blk.histogram()[255]
        if count < SLIVER_MIN_PX:
            continue
        # Every red pixel of the patch must be inside the extreme-corner triangle ...
        if ImageChops.multiply(blk, outside).getbbox():
            return 0
        # ... touch BOTH edges of the corner, form one smooth stroke (at most one red run per row and column,
        # which excludes textured red content such as hands, lanyards or fabric) and be thin everywhere
        # (no blob survives an erosion).
        if not _touches_both_edges(blk, tri) or not _single_stroke(blk, tri):
            return 0
        if blk.filter(ImageFilter.MinFilter(erode)).getbbox():
            return 0
        box = blk.getbbox()
        ext = max(box[2], box[3])
        need = max(need, ext)
    if not need:
        return 0
    d = _clean_inset(mask, 0, mn, max(need, int(mn * CROP_LIMIT)))
    return (d if d is not None else need) + 3


def detect_frame_inset(image):
    """Pixels to crop on every side of a PIL image to drop a baked-in red frame; 0 when none is detected."""
    w, h = image.size
    mn = min(w, h)
    if mn < MIN_SIDE:
        return 0
    mask = _red_mask(image)
    inset = _full_frame_inset(mask, mn)
    if not inset:
        inset = _corner_sliver_inset(mask, mn)
    if inset <= 0 or inset * 2 >= mn * 0.5:
        return 0
    return inset


def baked_frame_inset(path):
    """``detect_frame_inset`` for an image file; 0 for a missing or unreadable file.  Cached per file version."""
    try:
        st = os.stat(path)
        key = (os.path.abspath(path), st.st_mtime_ns, st.st_size)
    except OSError:
        return 0
    if key not in _cache:
        try:
            with Image.open(path) as im:
                im.load()
                _cache[key] = detect_frame_inset(im)
        except Exception:
            _cache[key] = 0
    return _cache[key]


def trim_image(image, inset=None):
    """Return ``image`` cropped by its detected (or given) inset; the same object when there is nothing to trim."""
    if inset is None:
        inset = detect_frame_inset(image)
    if inset <= 0:
        return image
    w, h = image.size
    return image.crop((inset, inset, w - inset, h - inset))
