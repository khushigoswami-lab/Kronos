/** 02A/02B executable physical-mouse proof. ORC runs later under its pinned
 * local exclusive admission and merge/deploy exclusion. No J adapter or lease.
 * Needs four adjacent Test rows in one configured section, one in another. */
import { test, expect, type Page, type APIRequestContext } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, relative, isAbsolute } from "node:path";
import { openPlainProof, STAGING_ORIGIN } from "./plain-proof-binding";

const BASE = STAGING_ORIGIN;
const chapterId = process.env.B1_STAGING_CHAPTER_ID ?? "";
const chapterSlug = process.env.B1_STAGING_CHAPTER_SLUG ?? "";
const expectedCommit = process.env.B1_STAGING_EXPECTED_COMMIT ?? "";
const screenshotFolder = process.env.B1_PROOF_SCREENSHOTS ?? "";
type Row = { id: string; slideKey: string; label: string; section: string; displayOrder: number; isEnabled: boolean; isArchived?: boolean; copyOfSlideId?: string | null };
type Deck = { id: string; isDefault: boolean; orderedSlideDefinitionIds: string[]; updatedAt: string };
let proof: ReturnType<typeof openPlainProof>;

test.beforeAll(async () => {
  proof = openPlainProof({ ownershipPath: process.env.B1_PROOF_OWNERSHIP_PATH ?? "",
    ownershipSha256: process.env.B1_PROOF_OWNERSHIP_SHA256 ?? "", proofId: process.env.B1_PROOF_ID ?? "",
    chapterId, chapterSlug, expectedCommit });
  try {
    const destination = relative(resolve("artifacts/ppt-tuesday-20261013/daytime/B1"), resolve(screenshotFolder));
    if (!isAbsolute(screenshotFolder) || !destination || destination.startsWith("..") || isAbsolute(destination)) {
      throw new Error("Declare a screenshot subfolder under worktree daytime/B1");
    }
    mkdirSync(screenshotFolder, { recursive: true });
  } catch (error) { proof.close(); throw error; }
});
test.afterAll(() => { proof?.close(); });

async function assertProof(request: APIRequestContext) {
  await proof.assertServed(async () => {
    const response = await request.get(`${BASE}/api/health`);
    if (!response.ok() || new URL(response.url()).origin !== BASE) throw new Error("B1 health check failed");
    return response.json();
  });
}
function signature(rows: Row[]) {
  return rows.map(({ id, slideKey, section, displayOrder, isEnabled, isArchived, copyOfSlideId }) => ({ id, slideKey, section, displayOrder, isEnabled, isArchived, copyOfSlideId }));
}
async function definitions(page: Page): Promise<Row[]> {
  const response = await page.request.get(`${BASE}/api/chapters/${chapterId}/slide-definitions?enabledOnly=false`);
  expect(response.ok()).toBe(true);
  return (await response.json()).data;
}
async function sections(page: Page): Promise<string[]> {
  const response = await page.request.get(`${BASE}/api/chapters/${chapterId}/slide-sections`);
  expect(response.ok()).toBe(true);
  return (await response.json()).sections;
}
async function decks(page: Page) {
  const response = await page.request.get(`${BASE}/api/chapters/${chapterId}/ppt-sequences`);
  expect(response.ok()).toBe(true);
  return (await response.json()).data.map(({ id, isDefault, orderedSlideDefinitionIds, updatedAt }: Deck) => ({ id, isDefault, orderedSlideDefinitionIds, updatedAt }));
}
async function domOrder(page: Page) {
  return page.locator('[id^="slide-"]').evaluateAll(nodes => nodes.filter(node => node.querySelector('button[aria-label^="Preview "]')).map(node => node.id.slice(6)));
}
async function drag(page: Page, sourceId: string, targetId: string) {
  const source = page.locator(`[id="slide-${sourceId}"] button[aria-roledescription="sortable"]`);
  const target = page.locator(`[id="slide-${targetId}"]`);
  await source.scrollIntoViewIfNeeded();
  const from = await source.boundingBox();
  if (!from) throw new Error("Drag source must be visible.");
  const x = from.x + from.width / 2, y = from.y + from.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  try {
    await page.mouse.move(x, y + 8, { steps: 3 });
    await target.scrollIntoViewIfNeeded();
    const to = await target.boundingBox();
    if (!to) throw new Error("Drag target must be visible.");
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 25 });
    await page.waitForTimeout(250);
  } finally { await page.mouse.up(); }
}
function moved(order: string[], source: string, target: string, across = false) {
  const next = [...order];
  const from = next.indexOf(source), to = next.indexOf(target);
  if (from < 0 || to < 0 || from === to) throw new Error("Invalid drag fixture positions");
  next.splice(from, 1);
  next.splice(across && to > from ? to - 1 : to, 0, source);
  return next;
}
async function shot(page: Page, name: string) {
  const path = resolve(screenshotFolder, `${name}.png`);
  await page.screenshot({ path, fullPage: true });
  await test.info().attach(name, { path, contentType: "image/png" });
}
async function observeSave(page: Page, expected: string[], prefix: string) {
  await assertProof(page.request);
  const reordered = page.waitForResponse(response => response.url().endsWith("/slide-definitions/reorder") && response.request().method() === "PUT");
  await page.getByRole("button", { name: "Save Changes", exact: true }).click();
  expect((await reordered).ok()).toBe(true);
  const start = Date.now(); // Sampling clock begins at the completed reorder PUT.
  const observations = [];
  for (const delay of [300, 4000]) {
    await page.waitForTimeout(Math.max(0, delay - (Date.now() - start)));
    const dom = await domOrder(page);
    const api = (await definitions(page)).map(row => row.slideKey);
    expect(dom).toEqual(expected);
    expect(api).toEqual(expected);
    observations.push({ requestedMs: delay, actualMs: Date.now() - start, dom, api });
    await shot(page, `${prefix}-after-save-${delay}ms`);
  }
  await assertProof(page.request);
  await expect(page.getByRole("button", { name: "Save Changes", exact: true })).toHaveCount(0);
  await test.info().attach(`${prefix}-DOM-API`, { body: JSON.stringify(observations, null, 2), contentType: "application/json" });
}

test("02A/02B: physical one down, two down, up, across; delayed refetch and consecutive saves persist", async ({ page }) => {
  await assertProof(page.request);
  // ORC only: staging credentials are read by name, never logged or attached.
  const env = Object.fromEntries(readFileSync("C:/Users/Administrator/.secrets/staging-test.env", "utf8").split(/\r?\n/).filter(line => line && !line.startsWith("#") && line.includes("=")).map(line => {
    const at = line.indexOf("=");
    return [line.slice(0, at).trim(), line.slice(at + 1).trim().replace(/^["']|["']$/g, "")];
  }));
  const csrf = await page.request.get(`${BASE}/api/auth/csrf`);
  expect(csrf.ok()).toBe(true);
  const login = await page.request.post(`${BASE}/api/auth/callback/credentials`, { form: {
    csrfToken: (await csrf.json()).csrfToken, email: env.STAGING_CA_EMAIL, password: env.STAGING_CA_PASSWORD,
    json: "true", callbackUrl: BASE + "/",
  } });
  expect(login.ok()).toBe(true);
  const session = await page.request.get(`${BASE}/api/auth/session`);
  const user = (await session.json()).user;
  if (!user || user.role !== "CHAPTER_ADMIN" || user.chapterId !== chapterId || user.chapterSlug !== chapterSlug) {
    throw new Error("B1 authenticated chapter identity mismatch");
  }
  await assertProof(page.request);
  const before = await definitions(page);
  const beforeSections = await sections(page);
  const beforeDecks = await decks(page);
  // The restore API cannot recreate gaps/ties. Refuse before any mutations.
  if (before.some((row, index) => row.displayOrder !== index + 1)) throw new Error("ORC must admit a contiguous restorable order");
  const baseline = { slides: signature(before), configuredSections: beforeSections, sequences: beforeDecks };
  writeFileSync(resolve(screenshotFolder, "before-state.json"), JSON.stringify(baseline, null, 2));
  await page.goto(`${BASE}/${chapterSlug}/slide-manager`, { waitUntil: "networkidle" });
  if (new URL(page.url()).origin !== BASE || new URL(page.url()).pathname !== `/${chapterSlug}/slide-manager`) throw new Error("B1 page identity mismatch");
  await expect(page.locator('[id^="slide-"] button[aria-roledescription="sortable"]').first()).toBeVisible();
  const domBefore = await domOrder(page);
  expect([...domBefore].sort()).toEqual(before.map(row => row.slideKey).sort());
  const fixtures = before.filter(row => row.label.startsWith("Test ") && beforeSections.includes(row.section) && !row.copyOfSlideId && !row.isArchived);
  const visible = domBefore.map(key => before.find(row => row.slideKey === key)!);
  const group = visible.map((_, index) => visible.slice(index, index + 4)).find(group =>
    group.length === 4 && group.every(row => fixtures.some(fixture => fixture.id === row.id) && row.section === group[0].section));
  const other = fixtures.find(row => row.section !== group?.[0]?.section);
  if (!group || !other) throw new Error("ORC must provision reversible Test fixtures before this run.");
  const [a, b, c, d] = group;
  let changed = false;
  try {
    let expected = [...domBefore];
    for (const [name, source, target, across] of [
      ["one-down", a.slideKey, b.slideKey, false],
      ["two-down", a.slideKey, d.slideKey, false],
      ["up", a.slideKey, c.slideKey, false],
      ["across", a.slideKey, other.slideKey, true],
    ] as const) {
      await assertProof(page.request);
      await shot(page, `${name}-before-move`);
      await page.route("**/slide-definitions?*", async route => {
        await new Promise(resolve => setTimeout(resolve, 1500));
        await route.continue();
      });
      expected = moved(expected, source, target, across);
      await drag(page, source, target);
      await expect.poll(() => domOrder(page)).toEqual(expected); // Exact drop slot, not mere membership.
      await shot(page, `${name}-after-move-before-save`);
      changed = true; // Before Save: partial writes and failed observations enter restore.
      await observeSave(page, expected, name);
      await page.unroute("**/slide-definitions?*");
    }
    await assertProof(page.request);
    await page.reload({ waitUntil: "networkidle" });
    await expect.poll(() => domOrder(page)).toEqual(expected);
    expect((await definitions(page)).map(row => row.slideKey)).toEqual(expected);
    await shot(page, "after-reload");
  } finally {
    // Close delayed routes even on assertion failure, then restore via real API.
    try { await page.unrouteAll({ behavior: "wait" }); } finally {
    try {
      await assertProof(page.request);
      if (changed) {
        const current = await definitions(page);
        expect(current.map(row => row.id).sort()).toEqual(before.map(row => row.id).sort());
        for (const old of fixtures) {
          const now = current.find(row => row.id === old.id)!;
          if (now.section !== old.section || now.isEnabled !== old.isEnabled) {
            await assertProof(page.request);
            const response = await page.request.put(`${BASE}/api/chapters/${chapterId}/slide-definitions/${old.id}`, { data: { section: old.section, isEnabled: old.isEnabled }, maxRedirects: 0 });
            expect(response.ok()).toBe(true);
          }
        }
        await assertProof(page.request);
        const response = await page.request.put(`${BASE}/api/chapters/${chapterId}/slide-definitions/reorder`, { data: { orderedIds: before.map(row => row.id) }, maxRedirects: 0 });
        expect(response.ok()).toBe(true);
      }
      expect(signature(await definitions(page))).toEqual(signature(before));
      expect(await sections(page)).toEqual(beforeSections);
      expect(await decks(page)).toEqual(beforeDecks);
      await assertProof(page.request);
      writeFileSync(resolve(screenshotFolder, "restore-status.json"), JSON.stringify({ restored: true, fullHead: expectedCommit, chapterId }));
    } catch (error) {
      // Never restore across replaced/expired admission or a deployment change.
      // Preserve the baseline for ORC to recover under a new supervised admission.
      writeFileSync(resolve(screenshotFolder, "restore-status.json"), JSON.stringify({ restored: false, requiresORCRecovery: true, fullHead: expectedCommit, chapterId }));
      throw error;
    }
    }
  }
});
