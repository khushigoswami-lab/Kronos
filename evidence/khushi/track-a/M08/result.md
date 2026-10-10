# M08: Timers Preserved in Every Slide Order Audit

- **Requirement:** Weekly (30s) and R&T (15s) slides keep their countdown timers across all ordering modes, including "Current slide order".
- **Status:** **works**

### Proof & Verification Details:
1. **Weekly Presentations (Slides 50–140, 91 presenters):**
   - Exactly 91 of 91 slides contain shape `countdown_30s_240px_silent_2925adf37a.mp4` (shape type: Movie/Media).
2. **Referrals & Testimonials (Slides 156–246, 91 presenters):**
   - Exactly 91 of 91 slides contain shape `countdown_15s_240px_silent_2925adf37a.mp4` (shape type: Movie/Media).
3. **Automated Test Suite:**
   - `test_theme_timer.py` and `test_weekly_presentation_layout.py` pass.
4. **Verdict:** **works**
