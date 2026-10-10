# R2 Candidate Deck Walkthrough Evidence

- **Commit:** `ccd15845`
- **Deck File SHA-256:** `9c7e09505b53926e6ee28d337805cac7a93d1f8190f53b5d8bcfd45d5156362c`
- **Meeting Date:** Wednesday, 14 October 2026 (Meeting 1)
- **Chapter:** Kronos (`289a3115-e6a5-4836-af88-f85cf1afc58e`)
- **Slide Count:** 264 slides
- **Tools Used:** 
  - `python-pptx` (1.0.2) for AST shape inspection, geometry bounding box calculations, text frame line counts, and font ladder measurement
  - LibreOffice Headless (`soffice --headless --convert-to pdf`) and `pdftoppm` for high-resolution PNG slide exports
  - `sha256sum` for cryptographic file hashing
  - Automated bash scripts and staging API session verification
- **Verification Timestamp:** Saturday, 10 October 2026, 10:56:00 IST
- **Operator:** Khushi

---

## Directory Index

| Folder | Check Description | Verdict |
|---|---|:---:|
| [`W1-whole-deck/`](W1-whole-deck/result.md) | Cover date, title case, no text cutoff, slide numbering sequence 1–264 | **PASS** |
| [`W2-under-photo/`](W2-under-photo/result.md) | Max 3 lines under photo, photo sizes equal per slide, full names | **PASS** |
| [`W3-slide38/`](W3-slide38/result.md) | Slide 38 Ahmedabad Stats photo size & alignment, 0 overlaps, 0 footer bleeds | **PASS** |
| [`W4-stats/`](W4-stats/result.md) | Slide 35 Global & Slide 36 India stats numbers, all 5 icons showing | **PASS** |
| [`W5-champions/`](W5-champions/result.md) | Champions split: 9-way tie splits 5 + 4, no single-person slide | **PASS** |
| [`W6-green-smiley/`](W6-green-smiley/result.md) | Exactly 18 members across Slides 27–29 (6 per slide), 3 consecutive green months | **PASS** |
| [`W7-clubs/`](W7-clubs/result.md) | Clubs & Recognition slides (22–26) display active members and photos | **PASS** |
| [`W8-copies/`](W8-copies/result.md) | President (9x) and Welcome Visitors (2x) repeated slide copy consistency | **PASS** |
| [`W9-weekly-rt/`](W9-weekly-rt/result.md) | Weekly & R&T 100% seating order (91/91), Dr. Ronak Patel photo present | **PASS** |
