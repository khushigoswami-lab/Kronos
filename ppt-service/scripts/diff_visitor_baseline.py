"""Diff slide XMLs between pre/post pptx fixtures for MR-E regression check.

For the 6-visitor case (single slide both pre and post), slide1.xml must be
byte-identical — proves the chunk-of-6 path doesn't perturb the pre-MR-E
single-slide rendering.

For 7/12/13 cases, slide1.xml must equal pre slide1.xml truncated to its
first 6 visitors (since pre rendered all visitors on slide 1, the diff would
be on visitors 7+ which moved to a new slide). We don't assert byte-equality
here for >6 cases — see tests/test_visitor_pagination.py for behavioral
assertions on the new slides.
"""
import os
import sys
import zipfile

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROJECT_ROOT = os.path.dirname(REPO_ROOT)
BASELINE_DIR = os.path.join(PROJECT_ROOT, "tests", "fixtures", "baseline")


def list_slides(pptx_path):
    """Return ordered list of (slide_name, xml_bytes) for each slide in pptx."""
    out = []
    with zipfile.ZipFile(pptx_path) as z:
        names = sorted(
            (n for n in z.namelist() if n.startswith("ppt/slides/slide") and n.endswith(".xml")),
            key=lambda n: int(n[len("ppt/slides/slide"):-len(".xml")]),
        )
        for name in names:
            out.append((name, z.read(name)))
    return out


def main():
    failures = []

    # Critical regression check: 6-visitor case must be byte-equivalent.
    pre6 = list_slides(os.path.join(BASELINE_DIR, "r13-E-pre-6.pptx"))
    post6 = list_slides(os.path.join(BASELINE_DIR, "r13-E-post-6.pptx"))
    if len(pre6) != len(post6):
        failures.append(f"6-visitor slide count differs: pre={len(pre6)} post={len(post6)}")
    else:
        for (n, p), (m, q) in zip(pre6, post6):
            if p != q:
                failures.append(f"6-visitor {n}: XML differs (pre={len(p)}B post={len(q)}B)")
            else:
                print(f"  6-visitor {n}: byte-identical ({len(p)}B)  OK")

    # Higher counts: just print slide counts so we can see the new pagination.
    for n in (7, 12, 13):
        pre = list_slides(os.path.join(BASELINE_DIR, f"r13-E-pre-{n}.pptx"))
        post = list_slides(os.path.join(BASELINE_DIR, f"r13-E-post-{n}.pptx"))
        print(f"  {n}-visitor: pre slides={len(pre)} post slides={len(post)}")

    if failures:
        print("\nFAIL:")
        for f in failures:
            print(f"  - {f}")
        sys.exit(1)
    else:
        print("\nOK: 6-visitor slide is byte-identical pre/post (regression-free).")


if __name__ == "__main__":
    main()
