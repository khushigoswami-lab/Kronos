# Kronos BNI-TLR

Traffic Light Report Tracker for BNI chapters. Scores members on 7 metrics (Attendance, 1-2-1s, CEUs, Referrals, TYFCB, Visitors, Sponsors) using a Green/Amber/Red/Grey traffic light system.

**Production:** https://kronos.letsdoitsmartly.com

## Tech Stack

- **Framework:** Next.js 16 (App Router), TypeScript
- **Database:** PostgreSQL 15 + Prisma ORM
- **UI:** Tailwind CSS 4 + shadcn/ui, Recharts
- **Auth:** NextAuth v5
- **Automation:** Playwright worker (BNI Connect report scraping)
- **Deployment:** Docker Compose + Cloudflare Tunnel

## Features

- Traffic lights dashboard with 7-metric scoring and sort/filter
- Public scoreboard (`/public/{token}`) — shareable, no login needed
- Member profile system (`/profile/{token}`) — OTP-verified, VP approval workflow
- Evolution tracking — 12-month trend visualization
- Auto-fetch — Playwright scrapes PALMS/Sponsor/Slips reports from BNI Connect
- Dark/light theme — system preference + manual toggle
- Multi-chapter support with per-chapter scoring rules
- File uploads — member photo, company logo, product video/photos

## Environments

### Dev (Windows local)

```bash
npm install
npm run dev          # http://localhost:3000
```

**Env files:**
- `.env` — base config (DATABASE_URL pointing to local/Docker postgres)
- `.env.local` — local overrides (NEXTAUTH_SECRET, etc.)
- `.env.docker` — used by `docker compose up` for local Docker dev
- `.env.example` — template (committed to git)

### Prod (Hyper-V VM via Cloudflare Tunnel)

| Item | Value |
|------|-------|
| VM | `bni@192.168.2.25` (SSH key auth) |
| App path | `/home/bni/bni-tlr` |
| Domain | `kronos.letsdoitsmartly.com` |
| Containers | `bni-tlr-app` (Next.js), `bni-tlr-db` (Postgres), `bni-tlr-worker` (Playwright) |

**Deploy workflow:**
```bash
# From dev (Windows):
git push origin main

# On VM:
ssh bni@192.168.2.25
cd /home/bni/bni-tlr
git pull origin main
docker compose build app
docker compose up -d app
```

**Env files on prod:**
- `.env` — base config
- `.env.docker` — full config with SMTP, encryption keys (used by docker compose)

**Docker commands:**
```bash
docker compose ps                    # Check container status
docker compose logs -f app           # Follow app logs
docker compose logs -f bni-worker    # Follow worker logs
docker compose restart app           # Restart app
docker compose build app && docker compose up -d app  # Rebuild + deploy
```

**Database:**
```bash
# Backup
docker compose exec db pg_dump -U bni_user bni_tlr > backup.sql

# Restore
docker compose exec -T db psql -U bni_user bni_tlr < backup.sql

# Prisma migrations (run inside Docker)
docker compose run --rm app npx prisma migrate deploy
```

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
