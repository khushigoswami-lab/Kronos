# Kronos BNI-TLR

**Traffic Light Report Tracker for BNI Chapters**

A web application for tracking member engagement and performance across BNI (Business Network International) chapters using a color-coded traffic light scoring system.

## Features

- **Traffic Lights Report** - Color-coded member performance dashboard
- **Multi-chapter Support** - Manage multiple BNI chapters from one platform
- **Smart Data Import** - Import PALMS, Sponsor, and Slips reports with fuzzy matching
- **Configurable Scoring** - Customize scoring rules per chapter
- **Evolution Tracking** - 12-month performance trends
- **Role-based Access** - Super Admin and Chapter Admin roles
- **Dark Mode** - Full dark theme support

## Tech Stack

- **Framework**: Next.js 16 (App Router)
- **Language**: TypeScript
- **Database**: PostgreSQL + Prisma ORM
- **UI**: Tailwind CSS + Radix UI
- **Auth**: NextAuth v5
- **Deployment**: Docker Compose

## Quick Start

```bash
# Clone repository
git clone https://github.com/developer02-byte/Kronos-BNI-TLR.git
cd Kronos-BNI-TLR

# Install dependencies
npm install

# Setup environment
cp .env.example .env
# Edit .env with your database URL

# Run database migrations
npx prisma migrate dev

# Start development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Documentation

See the [docs/](docs/) folder for detailed documentation:

- [Setup Guide](docs/SETUP.md) - Development environment
- [Deployment](docs/DEPLOYMENT.md) - Production deployment
- [Features](docs/FEATURES.md) - Implemented vs pending
- [Architecture](docs/ARCHITECTURE.md) - System design
- [Troubleshooting](docs/TROUBLESHOOTING.md) - Common issues

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start dev server |
| `npm run build` | Production build |
| `npm run start` | Start production server |
| `npm run lint` | Run ESLint |
| `npm run test` | Run Playwright tests |

## Deployment

The application runs on Docker Compose with PostgreSQL. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for details.

```bash
# Build and start
docker compose up -d --build

# View logs
docker logs bni-tlr-app-1 --tail 50
```

## Contributing

1. Create a feature branch from `develop`
2. Make your changes
3. Submit a pull request to `develop`
4. After review, merge to `main` for deployment

## Authors

- **Sasha** - Project Owner
- **Claude** - AI Development Assistant

## License

Private - All rights reserved

---

*Kronos BNI-TLR v1.0 | January 2026*
