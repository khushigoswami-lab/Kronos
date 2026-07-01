const fs = require('fs');
const path = require('path');

const logoPath = path.join(__dirname, 'cloudflare', 'TechnoDoc-Logo.png');
const outputPath = path.join(__dirname, 'cloudflare', 'kronos-maintenance-worker.js');

if (!fs.existsSync(logoPath)) {
  console.error('Error: TechnoDoc-Logo.png not found at ' + logoPath);
  process.exit(1);
}

// 1. Read logo and convert to base64
const logoBase64 = fs.readFileSync(logoPath).toString('base64');

// 2. Define the HTML content (based on maintenance.html)
const MAINTENANCE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Under Maintenance — Kronos</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600&display=swap" rel="stylesheet">
  <style>
    *, *::before, *::after {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    /* Light theme tokens — matches globals.css :root */
    :root {
      --background:        #F0F1F3;
      --card:              #FAFAFA;
      --card-foreground:   #202124;
      --foreground:        #202124;
      --muted-foreground:  #5F6368;
      --border:            #D2D2D4;
      --muted:             #E8E8EA;
      --bni-red:           #CF202E;
    }

    /* Dark theme tokens — matches globals.css .dark */
    @media (prefers-color-scheme: dark) {
      :root {
        --background:        #0F1117;
        --card:              #1A1D27;
        --card-foreground:   #F0F0F2;
        --foreground:        #F0F0F2;
        --muted-foreground:  #9A9BA3;
        --border:            rgba(255, 255, 255, 0.1);
        --muted:             #242836;
        --bni-red:           #CF202E;
      }
    }

    body {
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      background-color: var(--background);
      color: var(--foreground);
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 1.5rem;
    }

    .card {
      background-color: var(--card);
      color: var(--card-foreground);
      border: 1px solid var(--border);
      border-radius: 0.75rem;
      padding: 3rem 2.5rem;
      max-width: 460px;
      width: 100%;
      text-align: center;
    }

    /* BNI red top accent bar */
    .card-accent {
      width: 48px;
      height: 4px;
      background-color: var(--bni-red);
      border-radius: 9999px;
      margin: 0 auto 2rem;
    }

    .icon-wrap {
      width: 52px;
      height: 52px;
      border-radius: 50%;
      background-color: var(--muted);
      border: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0 auto 1.5rem;
    }

    .icon-wrap svg {
      width: 24px;
      height: 24px;
      color: var(--bni-red);
    }

    h1 {
      font-family: 'Fraunces', Georgia, serif;
      font-size: 1.75rem;
      font-weight: 600;
      color: var(--card-foreground);
      margin-bottom: 0.625rem;
      letter-spacing: -0.02em;
    }

    .subtitle {
      font-size: 0.95rem;
      color: var(--muted-foreground);
      line-height: 1.6;
      margin-bottom: 2rem;
    }

    .divider {
      border: none;
      border-top: 1px solid var(--border);
      margin-bottom: 1.5rem;
    }

    .brand-row {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.5rem;
    }

    .brand-logo {
      height: 56px;
      width: auto;
      object-fit: contain;
      background-color: #ffffff;
      border-radius: 0.5rem;
      padding: 6px 10px;
    }

    .brand-name {
      font-size: 0.75rem;
      font-weight: 500;
      color: var(--muted-foreground);
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }

    @media (max-width: 480px) {
      .card {
        padding: 2rem 1.25rem;
      }
      h1 {
        font-size: 1.4rem;
      }
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="card-accent"></div>

    <div class="icon-wrap">
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
        <path stroke-linecap="round" stroke-linejoin="round" d="M11.42 15.17L17.25 21A2.652 2.652 0 0021 17.25l-5.877-5.877M11.42 15.17l2.496-3.03c.317-.384.74-.626 1.208-.766M11.42 15.17l-4.655 5.653a2.548 2.548 0 11-3.586-3.586l6.837-5.63m5.108-.233c.55-.164 1.163-.188 1.743-.14a4.5 4.5 0 004.486-6.336l-3.276 3.277a3.004 3.004 0 01-2.25-2.25l3.276-3.276a4.5 4.5 0 00-6.336 4.486c.091 1.076-.071 2.264-.904 2.95l-.102.085m-1.745 1.437L5.909 7.5H4.5L2.25 3.75l1.5-1.5L7.5 4.5v1.409l4.26 4.26m-1.745 1.437l1.745-1.437m6.615 8.206L15.75 15.75M4.867 19.125h.008v.008h-.008v-.008z" />
      </svg>
    </div>

    <h1>Under Maintenance</h1>
    <p class="subtitle">
      Kronos is temporarily unavailable.<br>
      We'll be back up shortly — thank you for your patience.
    </p>

    <hr class="divider">

    <div class="brand-row">
      <img src="data:image/png;base64,${logoBase64}" alt="TechnoDoc Solutions" class="brand-logo">
      <span class="brand-name">Kronos BNI &nbsp;&middot;&nbsp; TechnoDoc Solutions</span>
    </div>
  </div>
</body>
</html>`;

// 3. Define the full Worker script
const workerScriptContent = `const MAINTENANCE_HTML = \`${MAINTENANCE_HTML}\`;

const BYPASS_COOKIE_NAME = "kronos_maintenance_bypass";
const DEFAULT_BYPASS_TOKEN = "AdminSecretBypass2026"; // Fallback secret token to bypass maintenance for testing

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const token = env.BYPASS_TOKEN || DEFAULT_BYPASS_TOKEN;

    // 1. Check for bypass in query parameters (?bypass=SecretBypassToken)
    if (url.searchParams.get("bypass") === token) {
      const response = await fetch(request);
      
      // To mutate response headers safely across all environments (including 204, 304, 101 status codes where bodies are prohibited)
      let newResponse;
      if (response.status === 204 || response.status === 304 || response.status === 101) {
        newResponse = new Response(null, response);
      } else {
        newResponse = new Response(response.body, response);
      }
      
      // Set secure cookie so admin can browse other pages without re-adding the param
      newResponse.headers.append(
        "Set-Cookie",
        \`\${BYPASS_COOKIE_NAME}=\${token}; Path=/; HttpOnly; Secure; SameSite=Lax\`
      );
      return newResponse;
    }

    // 2. Check for bypass cookie
    const cookieHeader = request.headers.get("Cookie") || "";
    if (cookieHeader.includes(\`\${BYPASS_COOKIE_NAME}=\${token}\`)) {
      return fetch(request);
    }

    let response;
    try {
      response = await fetch(request, {
        // If origin hangs, timeout after 15 seconds to prevent browser hanging indefinitely
        signal: AbortSignal.timeout(15000),
      });
    } catch (err) {
      // Origin unreachable, connection refused, or timed out
      return maintenancePage(request);
    }

    // 5xx = server error -> show maintenance page
    // 4xx = legitimate app response (401 login, 404, etc.) -> pass through
    if (response.status >= 500) {
      return maintenancePage(request);
    }

    return response;
  },
};

function maintenancePage(request) {
  const acceptHeader = request.headers.get("Accept") || "";
  const url = new URL(request.url);

  // If client expects JSON (e.g. mobile app, API request), return JSON instead of HTML
  if (acceptHeader.includes("application/json") || url.pathname.startsWith("/api/")) {
    return new Response(
      JSON.stringify({
        error: "Under Maintenance",
        message: "Kronos is temporarily undergoing maintenance. Please try again later.",
      }),
      {
        status: 503,
        headers: {
          "Content-Type": "application/json",
          "Retry-After": "300", // Tell search bots to check back in 5 minutes
          "Cache-Control": "no-store", // Do not cache maintenance pages
        },
      }
    );
  }

  // Otherwise return self-contained HTML page
  return new Response(MAINTENANCE_HTML, {
    status: 503,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Retry-After": "300",
      "Cache-Control": "no-store",
    },
  });
}
`;

fs.writeFileSync(outputPath, workerScriptContent, 'utf8');
console.log('Successfully generated the perfect maintenance worker script at: ' + outputPath);
