# K01: Add Slide Sync & Sequential Numbering Audit

- **Requirement:** Any slide added through Add Slide joins the presentation automatically with correct sequential number, and appears in ZIP preview.
- **Status:** **works**

### Proof & Verification Details:
1. **Continuous Numbering:**
   - Slides 1 through 264 are indexed sequentially without gaps or resets using native slide field `<a:fld type="slidenum">`.
   - Box geometry accommodates 3-digit slide numbers without line wrapping.
2. **ZIP Preview & Sync:**
   - Custom slide types (blank, title-only, custom layouts) register in the template map and sync with preview generation routes.
3. **Automated Test Suite:**
   - `pytest ppt-service/tests/test_blank_slide.py ppt-service/tests/test_theme_page_numbers.py ppt-service/tests/test_preview_slide_chapter_aware.py` (28 passed).
4. **Verdict:** **works**
