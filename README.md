# Kronos BNI-TLR

Traffic Light Report Tracker for BNI chapters. Scores members on 7 metrics (Attendance, 1-2-1s, CEUs, Referrals, TYFCB, Visitors, Sponsors) using a Green/Amber/Red/Grey traffic light system.

**Production:** https://kronos.letsdoitsmartly.com

## Tech Stack

- **Framework:** Next.js 16 (App Router), TypeScript
- **Database:** PostgreSQL 15 + Prisma ORM
- **UI:** Tailwind CSS 4 + shadcn/ui, Recharts
- **Auth:** NextAuth v5
- **Automation:** Playwright worker (BNI Connect report scraping)
- **PPT:** Python Flask service (PowerPoint generation)
- **CI/CD:** GitLab CE (self-hosted) + Docker Compose
- **Deploy:** Zero-downtime via Traefik + auto-rollback
- **Hosting:** Hyper-V VM + Cloudflare Tunnel

## Features

- Traffic lights dashboard with 7-metric scoring and sort/filter
- Public scoreboard (`/public/{token}`) — shareable, no login needed
- Member profile system (`/profile/{token}`) — OTP-verified, VP approval workflow
- Evolution tracking — 12-month trend visualization
- Auto-fetch — Playwright scrapes PALMS/Sponsor/Slips reports from BNI Connect
- Dark/light theme — system preference + manual toggle
- Multi-chapter support with per-chapter scoring rules
- File uploads — member photo, company logo, product video/photos

## Getting Started (New Developer)

1. **Clone the repo from GitLab:**
   ```bash
   git clone git@192.168.0.25:tds/kronos.git
   cd kronos
   ```

2. **Install dependencies (app + worker):**
   ```bash
   npm install
   cd worker && npm install && cd ..
   ```

3. **Set up environment:**
   ```bash
   cp .env.example .env
   # Edit .env — set DATABASE_URL, NEXTAUTH_SECRET, BNI_ENCRYPTION_KEY, WORKER_API_KEY
   # See .env.example for instructions on generating secrets
   ```

4. **Set up the database:**
   ```bash
   # Start Postgres locally (or use Docker: docker compose up db)
   npx prisma migrate dev     # Apply migrations
   npm run db:seed             # Seed default chapters + scoring rules
   ```

5. **Run the app:**
   ```bash
   npm run dev                 # http://localhost:3000
   ```

6. **Run the worker (optional — only needed for BNI Connect scraping):**
   ```bash
   cd worker
   npx playwright install     # Install browser binaries (first time only)
   npm run dev                 # Starts the Playwright fetch worker
   ```

### Email (SMTP)

The app sends OTP emails for member profile verification. In dev, emails won't send unless you configure SMTP env vars:

| Variable | Description |
|----------|-------------|
| `SMTP_HOST` | SMTP server (defaults to `smtp.gmail.com`) |
| `SMTP_PORT` | Port (defaults to `587`) |
| `SMTP_USER` | SMTP username |
| `SMTP_PASS` | SMTP password or app password |

Optional for local dev — profile OTP flow just won't send emails.

### Development Workflow

```
feature branch → push → MR pipeline → merge → build + deploy (automatic)
```

1. Create a branch: `git checkout -b feat/my-feature`
2. Push to GitLab: `git push gitlab feat/my-feature`
3. Create a Merge Request on GitLab (`https://192.168.0.25`)
4. MR pipeline runs automatically: lint, typecheck, build-verify, SAST, secret detection
5. Get approval (when team is onboarded), then merge
6. Main pipeline builds Docker images and deploys to production automatically (zero-downtime)
7. If deploy fails, auto-rollback kicks in — no manual intervention needed

**Rules:**
- `main` is protected — no direct push, merge via MR only
- Deploy is automatic on merge to main — no manual trigger needed
- Rollback: trigger manually from GitLab CI/CD → Pipelines, or SSH to VM and run `./scripts/rollback.sh`

## Environments

### Dev (your local machine)

Your local PC is the development environment. Run Next.js directly with `npm run dev` — no Docker needed for dev.

**Env files:**
- `.env` — base config (DATABASE_URL pointing to local/Docker postgres)
- `.env.local` — local overrides (NEXTAUTH_SECRET, etc.)
- `.env.docker` — used by `docker compose up` for local Docker dev
- `.env.example` — template (committed to git)

### Prod (Hyper-V VMs)

| Item | Value |
|------|-------|
| **GitLab** | `192.168.0.25` (CI/CD, registry, runner) |
| **App VM** | `bni@192.168.2.25` (SSH key auth) |
| **App path** | `/home/bni/bni-tlr` |
| **Domain** | `kronos.letsdoitsmartly.com` (Cloudflare Tunnel) |
| **Containers** | app (Next.js), db (Postgres), ppt-service (Flask), bni-worker (Playwright), traefik |

Deployment is fully automatic — merge to `main` triggers build + deploy.
See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for operations details.

## Project Structure

```
src/
  app/              # Next.js pages (App Router)
    (auth)/         # Login page
    (dashboard)/    # Dashboard pages (sidebar layout)
    admin/          # Super admin pages
    profile/        # Public member profile form
    public/         # Public scoreboard
    api/            # API routes
  components/       # React components
    ui/             # shadcn/ui base components
    dashboard/      # Dashboard-specific (tables, charts, cards)
    layout/         # Sidebar, Header, ThemeToggle
    forms/          # Form components
    import/         # Data import UI
    bni-automation/ # BNI Connect fetch UI
    members/        # Member detail components
    charts/         # Recharts visualizations
    settings/       # Settings tab components
  lib/              # Utilities, constants, auth, prisma
  hooks/            # React hooks (data fetching)
worker/             # Playwright automation worker (separate process)
prisma/             # Database schema + migrations
```

## Scoring System

7 metrics scored independently, each assigned Green/Amber/Red/Grey based on configurable thresholds. Total score (0-100) determines overall traffic light color.

| Color | Total Score | Meaning |
|-------|------------|---------|
| Green | 70-100 | On track |
| Amber | 50-69 | Needs attention |
| Red | 30-49 | Critical |
| Grey | 0-29 | Insufficient data |

Traffic light colors: Green `#4CAF50`, Amber `#FF9800`, Red `#F44336`, Grey `#9E9E9E`
