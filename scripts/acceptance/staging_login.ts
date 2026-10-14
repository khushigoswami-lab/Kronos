/** Env-only staging login. All requests and redirects fail closed on host policy. */
import { chromium, type APIRequestContext, type Browser, type Route } from '@playwright/test';

const STAGING = 'https://staging.letsdoitsmartly.com';
const REFUSED = 'Host/URL refused: only exact HTTPS staging host allowed (localhost is TEST-ONLY)';

export function guardUrl(value: string, originOnly = false, testOnlyLocalhost = false): string {
  try {
    if (/[\x00-\x20\x7f\\%]/.test(value)) throw new Error();
    const authority = /^https?:\/\/([^/?#]+)/.exec(value)?.[1];
    if (!authority || !/^(staging\.letsdoitsmartly\.com|localhost)(:\d+)?$/i.test(authority)) throw new Error();
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) ||
        !['staging.letsdoitsmartly.com', 'localhost'].includes(url.hostname) ||
        (url.hostname === 'localhost' && !testOnlyLocalhost) ||
        url.username || url.password || url.hash ||
        (url.port && Number(url.port) < 1) ||
        (url.hostname === 'staging.letsdoitsmartly.com' && (url.protocol !== 'https:' || url.port)) ||
        (originOnly && (url.pathname !== '/' || url.search))) throw new Error();
  } catch {
    throw new Error(REFUSED);
  }
  return value;
}

export async function guardBrowserRoute(route: Route): Promise<void> {
  let response;
  try {
    const url = guardUrl(route.request().url());
    response = await route.fetch({ maxRedirects: 0, timeout: 30_000 });
    if (response.status() >= 300 && response.status() < 400) {
      guardUrl(new URL(response.headers().location || '', url).href);
      // Browsers can follow redirects outside route interception: abort all of them.
      throw new Error('Redirect refused');
    }
    await route.fulfill({ response });
  } catch {
    await route.abort('blockedbyclient');
  } finally {
    await response?.dispose();
  }
}

export async function authenticate(api: APIRequestContext, baseURL: string, chapterId: string, pair: readonly [string, string], testOnlyLocalhost = false): Promise<void> {
  guardUrl(baseURL, true, testOnlyLocalhost);
  const base = baseURL.replace(/\/$/, '');
  async function call(path: string, form?: Record<string, string>) {
    const url = guardUrl(base + path, false, testOnlyLocalhost);
    const response = await api.fetch(url, {
      method: form ? 'POST' : 'GET', form, maxRedirects: 0, timeout: 30_000,
      headers: form ? { 'X-Auth-Return-Redirect': '1' } : undefined,
    });
    try {
      if (response.status() >= 300 && response.status() < 400) {
        guardUrl(new URL(response.headers().location || '', url).href);
        throw new Error('Login redirect refused');
      }
      if (!response.ok()) throw new Error('Login HTTP request refused');
      return await response.json();
    } finally {
      await response.dispose();
    }
  }
  const csrf = (await call('/api/auth/csrf')).csrfToken;
  if (typeof csrf !== 'string' || !csrf) throw new Error('Login CSRF unavailable');
  await call('/api/auth/callback/credentials', {
    csrfToken: csrf, email: pair[0], password: pair[1], json: 'true', callbackUrl: base + '/',
  });
  const user = (await call('/api/auth/session')).user;
  if (!user?.id || user.role !== 'CHAPTER_ADMIN' || user.chapterId !== chapterId) {
    throw new Error('Session is not the expected chapter admin');
  }
}

export async function stagingLogin(browser: Browser, options: { baseURL?: string; chapterId: string }) {
  const baseURL = guardUrl(options.baseURL ?? STAGING, true);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(options.chapterId)) throw new Error('Explicit safe chapter ID required');
  const email = process.env.STAGING_CA_EMAIL;
  const password = process.env.STAGING_CA_PASSWORD;
  if (!email || !password) throw new Error('Set STAGING_CA_EMAIL and STAGING_CA_PASSWORD in the process environment');
  // Direct Browser.newContext does not inherit the app runner's trace setting.
  // No recordHar option and no tracing.start: login POST bodies stay in memory.
  const context = await browser.newContext({ serviceWorkers: 'block' });
  try {
    await context.route('**/*', guardBrowserRoute);
    await context.routeWebSocket('**/*', socket => socket.close());
    await authenticate(context.request, baseURL, options.chapterId, [email, password]);
    return context;
  } catch {
    await context.close();
    throw new Error('Staging login failed; private details suppressed');
  }
}

async function main() {
  if (process.argv.slice(2).length > 0) throw new Error('Unsupported CLI arguments; use process environment variables');
  const chapterId = process.env.STAGING_CHAPTER_ID ?? '';
  // The live CLI ignores all origin overrides, including localhost SSH tunnels.
  const baseURL = guardUrl(STAGING, true);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(chapterId)) throw new Error('Set STAGING_CHAPTER_ID');
  if (!process.env.STAGING_CA_EMAIL || !process.env.STAGING_CA_PASSWORD) throw new Error('Set STAGING_CA_EMAIL and STAGING_CA_PASSWORD');
  const browser = await chromium.launch();
  try {
    const context = await stagingLogin(browser, { baseURL, chapterId });
    await context.close();
    console.log('Staging chapter-admin session verified; no auth state saved');
  } finally {
    await browser.close();
  }
}

if (typeof require !== 'undefined' && require.main === module) {
  main().catch(() => {
    console.error('STOP: staging login failed; private details suppressed');
    process.exitCode = 2;
  });
}
