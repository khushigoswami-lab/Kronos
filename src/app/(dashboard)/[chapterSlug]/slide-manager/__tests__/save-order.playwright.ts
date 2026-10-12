/**
 * 02A/02B real-browser proof, based on runA2.py/runC.py/runD.py.
 * NOT EXECUTED by B1: requires ORC scheduling and the published central lease.
 * The ORC adapter exports assertActive({ tool, chapterId, expectedCommit }),
 * invoking the central lease tool and verifying the scheduled served commit.
 * No local lease implementation or unchecked "lease held" flag is accepted.
 * ORC provisions >=4 Test rows in one section and >=1 in another beforehand.
 */
import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const BASE = "https://staging.letsdoitsmartly.com";
const CENTRAL_LEASE = "G:/Projects/GoGreen/artifacts/ppt-tuesday-20261013/tools/staging_lease.py";
const chapterId = process.env.B1_STAGING_CHAPTER_ID ?? "";
const chapterSlug = process.env.B1_STAGING_CHAPTER_SLUG ?? "";
const expectedCommit = process.env.B1_STAGING_EXPECTED_COMMIT ?? "";
const adapterPath = process.env.B1_STAGING_LEASE_ADAPTER ?? "";
type Row = { id: string; slideKey: string; label: string; section: string; displayOrder: number; isEnabled: boolean; isArchived?: boolean; copyOfSlideId?: string | null };
type Deck = { id: string; isDefault: boolean; orderedSlideDefinitionIds: string[]; updatedAt: string };
type LeaseAdapter = { assertActive: (input: { tool: string; chapterId: string; expectedCommit: string }) => Promise<void> };
let lease: LeaseAdapter;

test.beforeAll(async () => {
  if (!existsSync(CENTRAL_LEASE) || !adapterPath || !chapterId || !chapterSlug || !/^[a-f0-9]{40}$/.test(expectedCommit)) {
    throw new Error("ORC scheduling, central staging_lease.py, validation adapter, chapter and exact served commit are required.");
  }
  lease = await import(pathToFileURL(adapterPath).href) as LeaseAdapter;
  if (typeof lease.assertActive !== "function") throw new Error("Missing central lease validation adapter.");
  await assertLease();
});

async function assertLease() {
  await lease.assertActive({ tool: CENTRAL_LEASE, chapterId, expectedCommit });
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
  await target.scrollIntoViewIfNeeded();
  const from = await source.boundingBox();
  const to = await target.boundingBox();
  if (!from || !to) throw new Error("Drag fixtures must be visible.");
  const x = from.x + from.width / 2, y = from.y + from.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + (to.y > y ? 8 : -8), { steps: 3 });
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 25 });
  await page.waitForTimeout(250);
  await page.mouse.up();
}
function moved(order: string[], source: string, target: string, across = false) {
  const next = [...order];
  const from = next.indexOf(source), to = next.indexOf(target);
  next.splice(from, 1);
  next.splice(across && to > from ? to - 1 : to, 0, source);
  return next;
}
async function shot(page: Page, name: string) {
  await test.info().attach(name, { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
}
async function observeSave(page: Page, expected: string[], prefix: string) {
  await assertLease();
  const start = Date.now();
  const reordered = page.waitForResponse(response => response.url().endsWith("/slide-definitions/reorder") && response.request().method() === "PUT");
  await page.getByRole("button", { name: "Save Changes", exact: true }).click();
  expect((await reordered).ok()).toBe(true);
  const observations = [];
  for (const delay of [300, 1000, 4000, 8000]) {
    await page.waitForTimeout(Math.max(0, delay - (Date.now() - start)));
    const dom = await domOrder(page);
    const api = (await definitions(page)).map(row => row.slideKey);
    expect(dom).toEqual(expected);
    expect(api).toEqual(expected);
    observations.push({ requestedMs: delay, actualMs: Date.now() - start, dom, api });
    await shot(page, `${prefix}-after-save-${delay}ms`);
  }
  await test.info().attach(`${prefix}-DOM-API`, { body: JSON.stringify(observations, null, 2), contentType: "application/json" });
}

test("02A/02B: one down, two down, up, across; delayed refetch and two saves persist", async ({ page }) => {
  await assertLease();
  // Consume staging-test.env by name. No credential or auth-response output.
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
  expect(Boolean((await session.json()).user)).toBe(true);
  const before = await definitions(page);
  const beforeSections = await sections(page);
  const beforeDecks = await decks(page);
  await test.info().attach("before-state", { body: JSON.stringify({ slides: signature(before), configuredSections: beforeSections, sequences: beforeDecks }, null, 2), contentType: "application/json" });
  await page.goto(`${BASE}/${chapterSlug}/slide-manager`, { waitUntil: "networkidle" });
  await expect(page.locator('[id^="slide-"] button[aria-roledescription="sortable"]').first()).toBeVisible();
  const domBefore = await domOrder(page);
  expect([...domBefore].sort()).toEqual(before.map(row => row.slideKey).sort());
  const fixtures = before.filter(row => row.label.startsWith("Test ") && !row.copyOfSlideId && !row.isArchived);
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
      ["two-down", b.slideKey, c.slideKey, false],
      ["up", d.slideKey, b.slideKey, false],
      ["across", a.slideKey, other.slideKey, true],
    ] as const) {
      await assertLease();
      await shot(page, `${name}-before-move`);
      // Delay the browser GET after Save; direct request API checks stay real.
      await page.route("**/slide-definitions?*", async route => {
        await new Promise(resolve => setTimeout(resolve, 1500));
        await route.continue();
      });
      expected = moved(expected, source, target, across);
      await drag(page, source, target);
      await expect.poll(() => domOrder(page)).toEqual(expected);
      await shot(page, `${name}-after-move-before-save`);
      changed = true;
      await observeSave(page, expected, name);
      await page.unroute("**/slide-definitions?*");
    }
    // All saves use the previous saved state without an intervening reload.
    await page.reload({ waitUntil: "networkidle" });
    await expect.poll(() => domOrder(page)).toEqual(expected);
    expect((await definitions(page)).map(row => row.slideKey)).toEqual(expected);
    await shot(page, "after-reload");
  } finally {
    if (changed) {
      await assertLease();
      const current = await definitions(page);
      expect(current.map(row => row.id).sort()).toEqual(before.map(row => row.id).sort());
      for (const old of fixtures) {
        const now = current.find(row => row.id === old.id)!;
        if (now.section !== old.section || now.isEnabled !== old.isEnabled) {
          const response = await page.request.put(`${BASE}/api/chapters/${chapterId}/slide-definitions/${old.id}`, { data: { section: old.section, isEnabled: old.isEnabled } });
          expect(response.ok()).toBe(true);
        }
      }
      const response = await page.request.put(`${BASE}/api/chapters/${chapterId}/slide-definitions/reorder`, { data: { orderedIds: before.map(row => row.id) } });
      expect(response.ok()).toBe(true);
    }
    expect(signature(await definitions(page))).toEqual(signature(before));
    expect(await sections(page)).toEqual(beforeSections);
    expect(await decks(page)).toEqual(beforeDecks);
    await test.info().attach("restoration-checked", { body: JSON.stringify({ orderSectionsEnabledRestored: true, sectionsUnchanged: true, savedDecksUnchanged: true }), contentType: "application/json" });
  }
});
