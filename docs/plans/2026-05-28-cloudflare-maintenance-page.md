# Plan: Cloudflare Automatic Maintenance Page

**Date:** 2026-05-28  
**Scope:** Cloudflare only — zero changes to the Next.js app or server  
**Trigger:** Automatic — activates whenever the origin is unreachable or returns 5xx

---

## How it works

```
User browser
     │
     ▼
Cloudflare Edge  ──(Worker Route: kronos.letsdoitsmartly.com/*)──▶  Worker script
                                                                          │
                                                            ┌─────────────┴──────────────┐
                                                            │  fetch(request) to origin  │
                                                            └─────────────┬──────────────┘
                                                                          │
                                                          ┌───────────────┴──────────────┐
                                                          │                              │
                                                   Origin OK (2xx/3xx/4xx)       Origin down / 5xx
                                                          │                              │
                                                   Pass through as-is         Return maintenance page (503)
```

- Normal operation: Worker is invisible — all requests pass through to the VM
- Server down/crash/reboot: Worker catches the fetch error, returns the maintenance HTML
- Server returns 5xx: Worker intercepts and returns maintenance HTML
- 4xx responses (401, 403, 404, etc.) pass through normally — those are legitimate app responses

---

## Step 1 — The Worker code

Create a new file locally for reference: `cloudflare/kronos-maintenance-worker.js`

```javascript
const MAINTENANCE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Under Maintenance — Kronos</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: #0f172a;
      color: #e2e8f0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 1.5rem;
    }

    .card {
      background: #1e293b;
      border: 1px solid #334155;
      border-radius: 1rem;
      padding: 3rem 2.5rem;
      max-width: 480px;
      width: 100%;
      text-align: center;
      box-shadow: 0 25px 50px -12px rgba(0,0,0,0.5);
    }

    .icon {
      width: 64px;
      height: 64px;
      margin: 0 auto 1.5rem;
      color: #3b82f6;
    }

    h1 {
      font-size: 1.75rem;
      font-weight: 700;
      color: #f8fafc;
      margin-bottom: 0.75rem;
      letter-spacing: -0.025em;
    }

    .tagline {
      font-size: 1rem;
      color: #94a3b8;
      margin-bottom: 2rem;
      line-height: 1.6;
    }

    .divider {
      border: none;
      border-top: 1px solid #334155;
      margin: 1.5rem 0;
    }

    .brand {
      font-size: 0.8rem;
      color: #475569;
      letter-spacing: 0.05em;
      text-transform: uppercase;
    }

    @media (max-width: 480px) {
      .card { padding: 2rem 1.5rem; }
      h1 { font-size: 1.4rem; }
    }
  </style>
</head>
<body>
  <div class="card">
    <svg class="icon" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
      <path stroke-linecap="round" stroke-linejoin="round" d="M10.343 3.94c.09-.542.56-.94 1.11-.94h1.093c.55 0 1.02.398 1.11.94l.149.894c.07.424.384.764.78.93.398.164.855.142 1.205-.108l.737-.527a1.125 1.125 0 011.45.12l.773.774c.39.389.44 1.002.12 1.45l-.527.737c-.25.35-.272.806-.107 1.204.165.397.505.71.93.78l.893.15c.543.09.94.56.94 1.109v1.094c0 .55-.397 1.02-.94 1.11l-.893.149c-.425.07-.765.383-.93.78-.165.398-.143.854.107 1.204l.527.738c.32.447.269 1.06-.12 1.45l-.774.773a1.125 1.125 0 01-1.449.12l-.738-.527c-.35-.25-.806-.272-1.203-.107-.397.165-.71.505-.781.929l-.149.894c-.09.542-.56.94-1.11.94h-1.094c-.55 0-1.019-.398-1.11-.94l-.148-.894c-.071-.424-.384-.764-.781-.93-.398-.164-.854-.142-1.204.108l-.738.527c-.447.32-1.06.269-1.45-.12l-.773-.774a1.125 1.125 0 01-.12-1.45l.527-.737c.25-.35.273-.806.108-1.204-.165-.397-.505-.71-.93-.78l-.894-.15c-.542-.09-.94-.56-.94-1.109v-1.094c0-.55.398-1.02.94-1.11l.894-.149c.424-.07.765-.383.93-.78.165-.398.143-.854-.108-1.204l-.526-.738a1.125 1.125 0 01.12-1.45l.773-.773a1.125 1.125 0 011.45-.12l.737.527c.35.25.807.272 1.204.107.397-.165.71-.505.78-.929l.15-.894z" />
      <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>

    <h1>Under Maintenance</h1>
    <p class="tagline">
      Kronos is currently undergoing maintenance.<br>
      We'll be back up shortly — thank you for your patience.
    </p>

    <hr class="divider">
    <p class="brand">Kronos BNI &nbsp;&middot;&nbsp; TechnoDoc Solutions</p>
  </div>
</body>
</html>`;

export default {
  async fetch(request, env, ctx) {
    let response;

    try {
      response = await fetch(request, {
        // If origin hangs (not just down), bail after 15 seconds
        signal: AbortSignal.timeout(15000),
      });
    } catch (err) {
      // Origin unreachable, connection refused, or timed out
      return maintenancePage();
    }

    // 5xx = server error, show maintenance page
    // 4xx = legitimate app response (login page, not found, etc.), pass through
    if (response.status >= 500) {
      return maintenancePage();
    }

    return response;
  },
};

function maintenancePage() {
  return new Response(MAINTENANCE_HTML, {
    status: 503,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Retry-After': '300',          // tell bots/crawlers to retry in 5 min
      'Cache-Control': 'no-store',   // never cache the maintenance page at edge or browser
    },
  });
}
```

**Why `fetch(request)` works without looping:** In Cloudflare Workers, a subrequest to the same host bypasses the Worker and goes directly to the origin. No recursion.

**Why 4xx passes through:** 401 (login required), 403, 404 — these are real app responses. Only 5xx means the server itself is broken.

**Why `AbortSignal.timeout(15000)`:** Catches hung origins (e.g., app process frozen but TCP port still open). Without this, the Worker would wait indefinitely.

---

## Step 2 — Deploy in Cloudflare Dashboard

### 2a. Create the Worker

1. Go to [dash.cloudflare.com](https://dash.cloudflare.com)
2. Left sidebar → **Workers & Pages**
3. Click **Create** → **Create Worker**
4. Name it: `kronos-maintenance`
5. Click **Deploy** (ignore the default hello-world code for now)
6. On the next screen, click **Edit code**
7. Delete all existing code in the editor
8. Paste the entire Worker code from Step 1 above
9. Click **Deploy** (top right)

### 2b. Add the Worker Route

1. In Cloudflare dashboard, click **Websites** (left sidebar)
2. Select your domain: `letsdoitsmartly.com`
3. Left sidebar → **Workers Routes**
4. Click **Add Route**
5. Fill in:
   - **Route:** `kronos.letsdoitsmartly.com/*`
   - **Worker:** `kronos-maintenance`
   - **Environment:** `production`
6. Click **Save**

That's it. The route is now live.

---

## Step 3 — Test it

### Test A: Server down
```bash
# SSH into your VM
ssh bni@192.168.2.25

# Stop the stack
sudo docker compose -f /path/to/docker-compose.yml down

# From your browser or another terminal:
curl -I https://kronos.letsdoitsmartly.com
# Expected: HTTP/2 503
# Expected body: your maintenance page HTML

# Bring it back up
sudo docker compose -f /path/to/docker-compose.yml up -d
```

### Test B: Verify normal operation resumes
```bash
curl -I https://kronos.letsdoitsmartly.com
# Expected: HTTP/2 200 (or 302 redirect to /login)
# The maintenance page should NOT appear
```

### Test C: Check the maintenance page visually
While the server is down, open `https://kronos.letsdoitsmartly.com` in a browser.
You should see the dark card with the gear icon and "Under Maintenance" heading.

---

## What this does NOT cover

- **Planned maintenance toggle** — this plan is automatic-only. If you ever need a manual "flip a switch" mode, that requires adding a Cloudflare KV store with a flag variable. Keep as a future task.
- **Email/Slack notification when server goes down** — this would be a separate Cloudflare Worker or external uptime monitor (e.g., UptimeRobot pinging the site and alerting via email).
- **Estimated time display** — skipped intentionally since it's automatic (we don't know the ETA).

---

## Files changed

| File | Change |
|------|--------|
| `cloudflare/kronos-maintenance-worker.js` | New — source of truth for the Worker code |
| Cloudflare dashboard | Worker created + route added (not in git) |

> Note: Cloudflare dashboard config is not in git. The JS file in `cloudflare/` serves as the source of truth so the code is version-controlled even if the dashboard config isn't.
