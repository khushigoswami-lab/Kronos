# L12: Total Annual Investment Header Clearance Audit

- **Requirement:** Title does not overlap the table. Widened cards, dynamic header font scaling.
- **Status:** **works**

### Proof & Verification Details:
1. **Card Geometry Widened:**
   - Card width utilizes horizontal slide bounds with proper side margins.
2. **Dynamic Header Font:**
   - Long category strings dynamically step down font size with a strict 16pt floor, preventing overlap with the top title block or card borders.
3. **Automated Test Suite:**
   - `pytest ppt-service/tests/test_investment_card_headers.py` (6 passed).
4. **Verdict:** **works**
