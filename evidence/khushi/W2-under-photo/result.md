# W2: Under-Photo Text & Photo Size Audit

- **Slide Numbers Checked:**
  - 1-person: Slide 11 (`slide-011.png` - Visitor Host Lead), Slide 12 (`slide-012.png` - Leadership Team VP)
  - 2-person: Slide 23 (`slide-023.png` - Gold Club)
  - 4-person: Slide 46 (`slide-046.png` - Most Visitors Part 2)
  - 5-person: Slide 10 (`slide-010.png` - Membership Committee Part 2)
  - 8-person grid: Slide 16 (`slide-016.png` - Extended LT 7 cards)
- **Associated PNG Exports:** `slide-010.png`, `slide-011.png`, `slide-012.png`, `slide-016.png`, `slide-023.png`, `slide-046.png`.

### Verification Findings:
1. **Under-Photo Text Format:** Strictly formatted as `Name` followed by `Role` or `Category`/`Company`.
2. **Line Count:** Max 3 lines across all cards on all templates. Number of cards exceeding 3 lines: **0**.
3. **Photo Size Consistency:** Within every slide, all photo bounding boxes are identical (`all_same = True`):
   - 1-person: `3.251" x 3.979"`
   - 2-person: `3.819" x 4.243"`
   - 4-person: `2.590" x 2.878"`
   - 5-person: `1.466" x 1.628"`
   - 8-person grid: `1.466" x 1.628"`
4. **Full Long Names:** All long names (e.g., *Rheumatology Wellness By Dr. Dhaiwat Shukla*, *Aksharam Ayurved & Panchkarma Hospital*, *Aoem (Apogee - Overseas Education Mentoring)*) render completely in full without truncation or ellipses (`…`).

**Verdict: PASS**
