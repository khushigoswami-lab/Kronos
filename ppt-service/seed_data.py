"""Seed meeting_data.json with empty slide shells for local ppt-builder bootstrap.

No member names, chapter figures, or fee amounts — those must come from live
DB / SlideDefinition.config / auto-generate only.
"""
import json
import os

from meeting_config import MEETING_SLIDES

data = {
    "slides": {slide["id"]: {} for slide in MEETING_SLIDES},
    "enabled": {},
}

out_path = os.path.join(os.path.dirname(__file__), "data", "meeting_data.json")
os.makedirs(os.path.dirname(out_path), exist_ok=True)
with open(out_path, "w", encoding="utf-8") as f:
    json.dump(data, f, indent=2, ensure_ascii=False)

print(f"Written {len(data['slides'])} empty slide shells to {out_path}")
