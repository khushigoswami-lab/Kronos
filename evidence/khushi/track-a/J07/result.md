# J07: Video Layout Library & Clearance Audit

- **Requirement:** Video layouts (title + video, full-bleed, half & half) maintain keep-out clearance with zero header/footer overlap.
- **Status:** **works**

### Proof & Verification Details:
1. **Aspect Ratio & Containment:**
   - Videos maintain true aspect ratio via letterboxing/pillarboxing (`contain_rect_math`) and never stretch.
2. **Chrome Clearance:**
   - Full-bleed videos suppress header and footer chrome.
   - Inset video layouts with titles strictly respect top title bounds and bottom branding waves.
3. **Automated Test Suite:**
   - `pytest ppt-service/tests/test_video_slide_full_bleed.py ppt-service/tests/test_r5_content_video_fit.py` (15 passed).
4. **Verdict:** **works**
