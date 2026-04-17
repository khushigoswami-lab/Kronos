"""Extract (name, category, company) from every Referrals & Testimonials
slide. Those slides contain 'Next Presenter' and have shapes laid out as
  shape[0] = Name, shape[1] = Category, shape[2] = Company.
Deduplicates by member name, keeping the first occurrence (first R&T slide).
Writes a clean CSV to /tmp and prints a readable table.
"""
from pptx import Presentation
import csv
import re
import sys

PATH = sys.argv[1] if len(sys.argv) > 1 else "d:/Projects/GoGreen/15april2026 this PC.pptx"
OUT_CSV = "d:/Projects/GoGreen/scripts/member-categories-extracted.csv"

NOISE = re.compile(
    r"^(next presenter|referrals.*testimonials|#mykron|#grow|@oneKron|"
    r"kronos|bni|iamkronos|\d+\s*$)",
    re.IGNORECASE,
)
NON_MEMBER_TITLES = {"Power Slot", "Tele Marketing"}  # observed false-positive section headers


def is_name(line):
    words = line.split()
    if not (2 <= len(words) <= 6):
        return False
    for w in words:
        if not re.match(r"^[A-Za-z.'\-]+$", w):
            return False
    return True


def shape_first_text(shape):
    if not getattr(shape, "has_text_frame", False):
        return ""
    for p in shape.text_frame.paragraphs:
        t = "".join(r.text for r in p.runs).strip()
        if t:
            return t
    return ""


def extract():
    prs = Presentation(PATH)
    rows = []
    for idx, slide in enumerate(prs.slides, start=1):
        if "Next Presenter" not in slide.element.xml:
            continue
        shape_texts = []
        for shape in slide.shapes:
            t = shape_first_text(shape)
            if not t or NOISE.search(t):
                continue
            shape_texts.append(t)
        for i, t in enumerate(shape_texts):
            if is_name(t) and t not in NON_MEMBER_TITLES:
                name = t
                category = shape_texts[i + 1] if i + 1 < len(shape_texts) else ""
                company = shape_texts[i + 2] if i + 2 < len(shape_texts) else ""
                if "next presenter" in category.lower():
                    category = ""
                if "next presenter" in company.lower():
                    company = ""
                rows.append((idx, name, category.replace("\u00a0", " "), company.replace("\u00a0", " ")))
                break

    # Dedupe by lowercased name — keep first occurrence (canonical R&T slide).
    seen = set()
    deduped = []
    for slide_idx, name, cat, co in rows:
        key = name.lower().replace(" ", "")
        if key in seen:
            continue
        seen.add(key)
        deduped.append((slide_idx, name, cat, co))
    return deduped


if __name__ == "__main__":
    rows = extract()
    # Only keep rows with a non-empty category (the user's requirement)
    rows = [r for r in rows if r[2].strip()]
    rows.sort(key=lambda x: x[1].lower())

    print(f"Found {len(rows)} unique members with a category:\n")
    print(f"  {'name':<32}  {'category':<40}  company")
    print(f"  {'-'*32}  {'-'*40}  {'-'*30}")
    for slide_idx, name, cat, co in rows:
        print(f"  {name[:32]:<32}  {cat[:40]:<40}  {co[:40]}")

    with open(OUT_CSV, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["name", "category", "company", "first_slide"])
        for slide_idx, name, cat, co in rows:
            w.writerow([name, cat, co, slide_idx])
    print(f"\nCSV written to {OUT_CSV}")
