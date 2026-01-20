# Kronos BNI-TLR

**Traffic Light Report Tracker for BNI Chapters**

A comprehensive web application for tracking member engagement and performance across BNI (Business Network International) chapters using a color-coded traffic light scoring system.

## Overview

Kronos BNI-TLR helps BNI chapter administrators monitor and improve member engagement through automated scoring, data import, and visual performance tracking. The system calculates member scores based on 7 key metrics (attendance, one-to-ones, CEUs, referrals, visitors, sponsorships, and TYFCB) and displays them using an intuitive traffic light system (Green, Amber, Red, Grey).

**Production URL**: https://kronos.letsdoitsmartly.com

## Key Features

- **Traffic Lights Report** - Color-coded member performance dashboard with 7-metric scoring system
- **Multi-chapter Support** - Manage multiple BNI chapters from one platform with independent configurations
- **Smart Data Import** - Import PALMS, Sponsor, and Slips reports with fuzzy name matching for accuracy
- **Configurable Scoring** - Customize scoring rules and thresholds per chapter
- **Evolution Tracking** - View 12-month performance trends and historical data
- **Role-based Access** - Secure access with Super Admin and Chapter Admin roles
- **Automated Report Download** - Playwright-based automation to fetch BNI Connect reports
- **Summary Analytics** - Dashboard with charts showing chapter-wide metrics
- **Dark Mode** - Full dark theme support for comfortable viewing

## Tech Stack

| Category | Technology |
|----------|-----------|
| **Framework** | Next.js 16 (App Router) |
| **Language** | TypeScript |
| **Database** | PostgreSQL 15 + Prisma ORM |
| **UI Components** | Tailwind CSS + Radix UI (shadcn/ui) |
| **Authentication** | NextAuth v5 (Credentials provider) |
| **Charts** | Recharts |
| **Automation** | Playwright (BNI Connect scraping) |
| **Deployment** | Docker Compose + Cloudflare Tunnel |
| **CI/CD** | GitHub Actions |

---

## Quick Start (5 minutes)

Get up and running in 5 minutes:

### 1. Clone Repository

```bash
git clone https://github.com/developer02-byte/Kronos-BNI-TLR.git
cd Kronos-BNI-TLR
git checkout develop
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Start Database (Docker)

```bash
docker compose up -d db
```

This starts PostgreSQL 15 on port 5432.

### 4. Configure Environment

```bash
cp .env.example .env
```

Edit `.env` with these required variables:

```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/bni_tlr?schema=public"
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="dev-secret-key-change-in-production"
```

### 5. Setup Database

```bash
npx prisma migrate dev
npx prisma generate
```

### 6. Start Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Development Environment

### Prerequisites

- **Node.js**: 20.x or later ([Download](https://nodejs.org/))
- **Docker Desktop**: For database (optional, can use local PostgreSQL)
- **Git**: For version control
- **VS Code**: Recommended IDE with extensions

### Full Setup Guide

#### Option A: Docker Development (Recommended)

Run the full stack in Docker:

```bash
docker compose up -d
```

This starts:
- **app**: Next.js application on port 3000
- **db**: PostgreSQL 15 on port 5432

Access the application at http://localhost:3000

#### Option B: Local PostgreSQL

If you prefer local PostgreSQL:

1. Install PostgreSQL 15+
2. Create database: `createdb bni_tlr`
3. Update `DATABASE_URL` in `.env` with your connection string
4. Run migrations: `npx prisma migrate dev`
5. Start dev server: `npm run dev`

### Environment Variables

Required variables in `.env`:

```env
# Database
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/bni_tlr?schema=public"

# NextAuth
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="generate-with: openssl rand -base64 32"

# Optional: BNI Connect Automation
BNI_EMAIL="your-bni-email@example.com"
BNI_PASSWORD="your-bni-password"
```

### Seed Database (Optional)

Load sample data:

```bash
npx prisma db seed
```

This creates:
- Sample chapter
- Test users (admin and chapter admin)
- Sample members with scores

---

## Project Structure

```
Kronos-BNI-TLR/
├── src/
│   ├── app/               # Next.js 16 App Router pages
│   ├── components/        # React components
│   ├── lib/               # Utilities and helpers
│   ├── actions/           # Server actions
│   └── types/             # TypeScript type definitions
├── prisma/
│   ├── schema.prisma      # Database schema
│   ├── migrations/        # Database migrations
│   └── seed.ts            # Seed data
├── worker/                # Background jobs and automation
├── docs/                  # Documentation
├── public/                # Static assets
└── docker-compose.yml     # Docker configuration
```

---

## Available Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start development server with hot reload |
| `npm run build` | Build production bundle |
| `npm run start` | Start production server |
| `npm run lint` | Run ESLint for code quality |
| `npm run test` | Run Playwright E2E tests |
| `npx prisma studio` | Open Prisma database GUI |
| `npx prisma migrate dev` | Create new database migration |
| `npx prisma db push` | Push schema changes (dev only) |
| `npx prisma generate` | Generate Prisma client |
| `npx prisma db seed` | Seed database with sample data |

### Docker Commands

```bash
# Start all services
docker compose up -d

# Start only database
docker compose up -d db

# View logs
docker logs bni-tlr-app-1 --tail 50

# Rebuild and restart
docker compose up -d --build

# Stop all services
docker compose down

# Stop and remove volumes
docker compose down -v
```

---

## Development Workflow

### Branch Strategy

```
main (production)
  ↑
develop (staging)
  ↑
feature/your-feature (work in progress)
```

### Workflow Steps

1. **Create Feature Branch**
   ```bash
   git checkout develop
   git pull origin develop
   git checkout -b feature/your-feature-name
   ```

2. **Make Changes**
   - Write code following project conventions
   - Run linter: `npm run lint`
   - Test locally: `npm run dev`
   - Run tests: `npm run test`

3. **Commit Changes**
   ```bash
   git add .
   git commit -m "feat: add your feature description"
   ```

4. **Push and Create PR**
   ```bash
   git push origin feature/your-feature-name
   ```
   - Create Pull Request to `develop` branch
   - Request review
   - Address feedback

5. **Merge to Production**
   - After testing on `develop`, create PR from `develop` to `main`
   - Merge triggers automated deployment

---

## IDE Setup

### VS Code Extensions

Recommended extensions for optimal development experience:

- **Prisma** - Syntax highlighting for Prisma schema
- **ESLint** - Code linting
- **Tailwind CSS IntelliSense** - Tailwind class autocomplete
- **TypeScript** - Enhanced TypeScript support
- **Prettier** - Code formatting
- **GitLens** - Git insights

### Settings

The project includes `.vscode/settings.json` with recommended settings for formatting, linting, and TypeScript.

---

## Deployment

The application runs in production on Docker Compose with PostgreSQL, deployed via automated scripts or GitHub Actions.

### Quick Deploy

```bash
# Option 1: Automated script (recommended)
./deploy-auto.sh

# Option 2: Manual Docker commands
docker compose up -d --build
docker logs bni-tlr-app-1 --tail 50
```

### Production Environment

- **Hosting**: Ubuntu 22.04 VM on Windows Hyper-V
- **Web Server**: Next.js (Node.js)
- **Database**: PostgreSQL 15 in Docker
- **Reverse Proxy**: Cloudflare Tunnel
- **Domain**: kronos.letsdoitsmartly.com

For complete deployment instructions, see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

---

## Documentation

Comprehensive documentation is available in the [docs/](docs/) folder:

| Document | Description |
|----------|-------------|
| [CONTRIBUTING.md](CONTRIBUTING.md) | **Development workflow, Git strategy, and contribution guidelines** |
| [PRODUCT.md](docs/PRODUCT.md) | Product requirements, features, and specifications |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Technical design, system architecture, and scoring logic |
| [DEPLOYMENT.md](docs/DEPLOYMENT.md) | Deployment workflows, CI/CD, and operations guide |
| [TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) | Common issues and solutions |

### Recommended Reading Order

New to the project? Read in this order:

1. **README.md** (this file) - Setup and overview
2. **[PRODUCT.md](docs/PRODUCT.md)** - Understand what we're building
3. **[ARCHITECTURE.md](docs/ARCHITECTURE.md)** - Learn the technical design
4. **[DEPLOYMENT.md](docs/DEPLOYMENT.md)** - Deploy and operate
5. **[TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md)** - Solve common issues

---

## Contributing

We welcome contributions! Follow these guidelines:

1. Create a feature branch from `develop`
2. Write clean, well-documented code
3. Follow existing code style and conventions
4. Test your changes locally
5. Submit a pull request to `develop`
6. After review and approval, changes will be merged
7. Production deployment happens via PR from `develop` to `main`

### Code Standards

- Use TypeScript for all new code
- Follow ESLint rules (`npm run lint`)
- Use Prettier for formatting
- Write meaningful commit messages
- Add comments for complex logic
- Update documentation when adding features

---

## Authors

- **Sasha** - Project Owner & Product Manager
- **Claude** - AI Development Assistant

---

## License

Private - All rights reserved

---

## Support & Troubleshooting

Having issues? Check these resources:

1. **[TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md)** - Common issues and solutions
2. **GitHub Issues** - Report bugs or request features
3. **Production Logs** - Check `docker logs bni-tlr-app-1`
4. **Database GUI** - Use `npx prisma studio` to inspect data

---

*Kronos BNI-TLR v1.0 | January 2026*
