# W2: Under-Photo Text & Photo Size Audit

- **Slide Numbers Checked:**
  - 1-person: Slide 8 (`slide-008.png` - Leadership Team: Jigar Shah, Vice President)
  - 2-person: Slide 10 (`slide-010.png` - Membership Committee: Hiren Panchal & Keyur Akbari)
  - 3-person: Slide 3 (`slide-003.png` - Success Story: Diya Shah, Krunal Machchhar, Smit Shah)
  - 4-person: Slide 46 (`slide-046.png` - Most Visitors Part 2: Prashant Patel, Purvi Kotak, Vyomesh Shah, Yashpal Chovatia)
  - 5-person: Slide 14 (`slide-014.png` - Visitor Host team - Members: Myra Thakker, Pradeep Punjabi, Vivek Kachhadiya, Nirav Thakkar, Kavit Shah)
  - 8-person grid: Slide 16 (`slide-016.png` - Extended LT: Dr. Riddhi Mehta, Tejas Shah, Prashant Patel, Binny Chauhan, Prashant Jani, Ruchita Patel, Kinnari Soni)
- **Associated PNG Exports:** `slide-003.png`, `slide-008.png`, `slide-010.png`, `slide-014.png`, `slide-016.png`, `slide-046.png`.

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
