// C28 (2026-05-04): Silver Sponsor A-F card slides render with the title
// "Silver Sponsor" (all 6 identical), but the catalog `label` retains the
// A/B/C/D/E/F suffix so the /slide-manager UI can still differentiate the
// six slots for the admin.
//
// The actual slide TITLE default lives in ppt-service/meeting_config.py
// (Python pulls it via the per-slide-field default-fill loop in app.py).
// This Node test guards the catalog labels and the role names, which must
// stay distinguishable on the admin side.

import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ROLES } from "../../src/lib/role-defaults.mjs";
import { SLIDE_SPEC_MAP } from "../../src/lib/ppt-slides.ts";

const LETTERS = ["a", "b", "c", "d", "e", "f"];

for (const letter of LETTERS) {
  const slideId = `slide_07${letter}_silver_sponsor_${letter}`;
  const slug = `silver-sponsor-${letter}`;
  const expectedLabel = `Silver Sponsor ${letter.toUpperCase()}`;

  test(`SLIDE_CATALOG label for ${slideId} keeps the ${letter.toUpperCase()} suffix`, () => {
    const spec = SLIDE_SPEC_MAP.get(slideId);
    assert.ok(spec, `${slideId} missing from catalog`);
    assert.equal(
      spec.label,
      expectedLabel,
      `Slide-manager label must read '${expectedLabel}' (admins differentiate the 6 slots).`
    );
  });

  test(`Role ${slug} keeps its 'Silver Sponsor ${letter.toUpperCase()}' name`, () => {
    const role = DEFAULT_ROLES.find((r) => r.slug === slug);
    assert.ok(role, `${slug} role must exist`);
    assert.equal(
      role.name,
      expectedLabel,
      `Designations UI shows the role name; must keep ${letter.toUpperCase()} suffix.`
    );
  });
}
