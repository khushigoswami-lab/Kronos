"""Read unedited central PowerPoint exports and measure painted pixel bands."""
import hashlib
import json
import sys
from pathlib import Path

from PIL import Image


def bounds(image, roi, colours):
    pixels = image.load()
    points = [(x, y) for y in range(roi[1], roi[3]) for x in range(roi[0], roi[2])
              if any(max(abs(pixels[x, y][c] - rgb[c]) for c in range(3)) <= 2 for rgb in colours)]
    if not points:
        raise ValueError("required painted component missing from export")
    return [min(x for x, y in points), min(y for x, y in points),
            max(x for x, y in points), max(y for x, y in points)]


def band(a, b):
    return max(b[0] - a[2] - 1, a[0] - b[2] - 1,
               b[1] - a[3] - 1, a[1] - b[3] - 1)


def measure(facts_path, png_dir, output):
    facts = json.loads(Path(facts_path).read_text(encoding="utf-8"))
    png_dir = Path(png_dir)
    receipt = json.loads((png_dir / "render-receipt.json").read_text(encoding="utf-8"))
    assert receipt["native_powerpoint"] and receipt["evidence_valid"]
    rows = []
    for fact in facts["slides"]:
        name = f"slide-{fact['slide']:03d}.png"
        path = png_dir / name
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        assert digest == receipt["png_sha256"][name]
        image = Image.open(path).convert("RGB")
        assert image.size == (1600, 900)
        ring_rgb = tuple(bytes.fromhex(fact["status"].lstrip("#")))
        ring = bounds(image, (110, 250, 535, 765), [ring_rgb])
        accent = bounds(image, (535, 245, 605, 375), [(245, 124, 0)])
        # Final timer is on the right; use actual movie xfrm to bound its ROI.
        tx, ty, tw, th = fact["timer_off_ext"]
        timer_roi = (int(tx / 914400 * 120), int(ty / 914400 * 120),
                     min(1600, int((tx + tw) / 914400 * 120) + 2), 900)
        timer = bounds(image, timer_roi, [(59, 72, 174)])
        title = bounds(image, (110, 160, 1100, 250), [(59, 72, 174)])
        text = bounds(image, (600, 275, 1425, 770), [(59, 72, 174), (93, 98, 104)])
        bands = {"ring_artwork": band(ring, accent), "ring_timer": band(ring, timer),
                 "ring_title_ink": band(ring, title), "ring_member_text_ink": band(ring, text),
                 "timer_member_text_ink": band(timer, text)}
        assert min(bands.values()) >= 6, (name, bands)
        rows.append({"slide": fact["slide"], "family": fact["family"], "status": fact["status"],
                     "no_photo": fact["no_photo"], "png_sha256": digest,
                     "painted_bounds_px": {"ring": ring, "artwork": accent, "timer": timer,
                                           "title": title, "member_text": text},
                     "clear_pixel_bands": bands})
    result = {"kind": "LOCAL FIXTURE ONLY; not staging or actual stored-master acceptance",
              "scale_px_per_in": 120, "required_clear_band_px": 6,
              "method": "Unedited PNGs; exact component RGB +/-2; conservative painted bounding boxes, inclusive endpoints",
              "minimum_clear_band_px": min(min(r["clear_pixel_bands"].values()) for r in rows),
              "slides": rows}
    Path(output).write_text(json.dumps(result, indent=2), encoding="utf-8")
    print({"native_fixture_slides": len(rows), "minimum_clear_band_px": result["minimum_clear_band_px"]})


if __name__ == "__main__":
    measure(*sys.argv[1:])
