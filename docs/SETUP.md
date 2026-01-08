# Development Setup Guide

## Prerequisites

- **Node.js**: 20.x or later
- **Docker Desktop**: For database (optional, can use local PostgreSQL)
- **Git**: For version control
- **VS Code**: Recommended IDE

## Quick Start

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

### 3. Database Setup

**Option A: Docker (Recommended)**

```bash
docker compose up -d db
```

**Option B: Local PostgreSQL**

Create a database named `bni_tlr` and update `.env` with your connection string.

### 4. Environment Variables

Copy the example file:

```bash
cp .env.example .env
```

Configure these required variables:

```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/bni_tlr?schema=public"
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="dev-secret-key-change-in-production"
```

### 5. Database Migration

```bash
npx prisma migrate dev
npx prisma generate
```

### 6. Seed Database (Optional)

```bash
npx prisma db seed
```

### 7. Start Development Server

```bash
npm run dev
```

Open http://localhost:3000 in your browser.

## Available Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start development server with hot reload |
| `npm run build` | Build production bundle |
| `npm run start` | Start production server |
| `npm run lint` | Run ESLint |
| `npm run test` | Run Playwright tests |
| `npx prisma studio` | Open Prisma database GUI |
| `npx prisma migrate dev` | Create new migration |
| `npx prisma db push` | Push schema changes (dev only) |

## Docker Development

Run the full stack in Docker:

```bash
docker compose up -d
```

This starts:
- **app**: Next.js application on port 3000
- **db**: PostgreSQL 15 on port 5432

## IDE Setup

### VS Code Extensions

Recommended extensions:
- Prisma
- ESLint
- Tailwind CSS IntelliSense
- TypeScript

### Settings

The project includes `.vscode/settings.json` with recommended settings for formatting and linting.

## Troubleshooting

See [TROUBLESHOOTING.md](TROUBLESHOOTING.md) for common issues.

---

*Last updated: January 8, 2026*
