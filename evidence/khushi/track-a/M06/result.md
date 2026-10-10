# M06: R&T Slide Metric Order Audit

- **Requirement:** 1-2-1s, then Referrals, then CEUs (left-to-right order).
- **Status:** **works**

### Proof & Verification Details:
1. **Candidate Deck AST Inspection (Slide 156):**
   - Shape `TextBox 9` (Label: `1-2-1s`): `left = 5.10"`
   - Shape `TextBox 10` (Label: `Referrals`): `left = 6.93"`
   - Shape `TextBox 11` (Label: `CEUs`): `left = 8.75"`
2. **Visual Slide Proof:**
   - Evaluated on Slide 156, Slide 245 (Deepak Dholakia), and Slide 246 (Dr. Ronak Patel).
   - In all slides, the three metric counters are positioned strictly in order: 1-2-1s on the left, Referrals in the center, and CEUs on the right.
3. **Verdict:** **works**
