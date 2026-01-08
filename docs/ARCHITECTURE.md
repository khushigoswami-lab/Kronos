# System Architecture

## Tech Stack

| Layer | Technology |
|-------|------------|
| **Framework** | Next.js 16 (App Router) |
| **Language** | TypeScript |
| **UI** | Tailwind CSS + Radix UI (shadcn/ui) |
| **Database** | PostgreSQL 15 |
| **ORM** | Prisma 5 |
| **Auth** | NextAuth v5 (beta) |
| **State** | TanStack React Query |
| **Charts** | Recharts |
| **Forms** | React Hook Form + Zod |
| **Testing** | Playwright |
| **Deployment** | Docker Compose |

## Project Structure

```
├── prisma/
│   ├── schema.prisma       # Database schema
│   └── seed.ts             # Seed data script
│
├── src/
│   ├── app/                # Next.js App Router
│   │   ├── (auth)/         # Auth pages (login)
│   │   ├── (dashboard)/    # Chapter admin pages
│   │   ├── admin/          # Super admin pages
│   │   └── api/            # API routes
│   │
│   ├── components/
│   │   ├── ui/             # Base UI components (shadcn)
│   │   ├── layout/         # Layout components
│   │   ├── dashboard/      # Dashboard widgets
│   │   ├── charts/         # Chart components
│   │   ├── forms/          # Form components
│   │   ├── import/         # Import wizard components
│   │   └── settings/       # Settings tab components
│   │
│   ├── hooks/              # Custom React hooks
│   ├── lib/                # Utilities and services
│   │   ├── auth.ts         # NextAuth configuration
│   │   ├── prisma.ts       # Prisma client
│   │   ├── scoring/        # Score calculation logic
│   │   ├── import/         # Import processing
│   │   └── validations/    # Zod schemas
│   │
│   ├── contexts/           # React contexts
│   ├── types/              # TypeScript types
│   └── constants/          # App constants
│
├── tests/                  # Playwright tests
├── docs/                   # Documentation
└── scripts/                # Utility scripts
```

## Data Model

```
User (Admin accounts)
  │
  └──→ Chapter (BNI chapters)
         │
         ├──→ Member (Chapter members)
         │      │
         │      ├──→ RawActivityData (Imported data)
         │      │
         │      └──→ MonthlyScore (Calculated scores)
         │
         ├──→ ScoringRule (Chapter-specific rules)
         │
         └──→ ImportBatch (Import history)

Global:
  └──→ ScoringRule (chapterId = null)
```

## Authentication Flow

```
                 ┌─────────────────┐
                 │   Login Form    │
                 └────────┬────────┘
                          │
                          ▼
                 ┌─────────────────┐
                 │  NextAuth API   │
                 │ (credentials)   │
                 └────────┬────────┘
                          │
                          ▼
                 ┌─────────────────┐
                 │  Prisma Query   │
                 │ (verify password)│
                 └────────┬────────┘
                          │
                          ▼
                 ┌─────────────────┐
                 │  JWT Token      │
                 │ (role, chapterId)│
                 └────────┬────────┘
                          │
                          ▼
                 ┌─────────────────┐
                 │  Middleware     │
                 │ (route protection)│
                 └─────────────────┘
```

## Scoring Calculation

```
1. Import Raw Data (PALMS/Sponsor/Slips reports)
          │
          ▼
2. Parse and Validate
          │
          ▼
3. Match Members (fuzzy matching)
          │
          ▼
4. Store RawActivityData
          │
          ▼
5. Calculate Scores (per metric)
   ├── Attendance (% rate → 0-10 pts)
   ├── 1-2-1s (per week → 0-20 pts)
   ├── CEUs (per week → 0-10 pts)
   ├── Referrals (per week → 0-25 pts)
   ├── TYFCB (6-month ratio → 0-5 pts)
   ├── Visitors (6-month count → 0-25 pts)
   └── Sponsors (6-month count → 0-5 pts)
          │
          ▼
6. Total Score (max 100)
          │
          ▼
7. Color Status
   ├── Green: ≥70
   ├── Yellow: ≥50
   ├── Orange: ≥30
   ├── Red: <30
   └── Grey: no data
```

## API Routes

| Route | Method | Description |
|-------|--------|-------------|
| `/api/auth/[...nextauth]` | * | Authentication |
| `/api/chapters` | GET, POST | List/create chapters |
| `/api/chapters/[id]` | GET, PUT, DELETE | Chapter CRUD |
| `/api/chapters/[id]/members` | GET, POST | List/create members |
| `/api/chapters/[id]/scores/traffic-lights` | GET | Traffic lights data |
| `/api/chapters/[id]/scores/summary` | GET | Summary statistics |
| `/api/chapters/[id]/scores/evolution` | GET | Evolution data |
| `/api/chapters/[id]/import` | POST | Import data |
| `/api/chapters/[id]/import/preview` | POST | Preview import |
| `/api/users` | GET, POST | List/create users |
| `/api/scoring-rules` | GET, PUT | Global rules |

## Deployment Architecture

```
┌─────────────────────────────────────────────┐
│              Windows Host                    │
│  ┌───────────────────────────────────────┐  │
│  │          Hyper-V                       │  │
│  │  ┌─────────────────────────────────┐  │  │
│  │  │     Ubuntu VM (192.168.2.25)    │  │  │
│  │  │  ┌───────────────────────────┐  │  │  │
│  │  │  │     Docker Compose        │  │  │  │
│  │  │  │  ┌─────────┬───────────┐  │  │  │  │
│  │  │  │  │  App    │    DB     │  │  │  │  │
│  │  │  │  │ (Next)  │ (Postgres)│  │  │  │  │
│  │  │  │  └─────────┴───────────┘  │  │  │  │
│  │  │  └───────────────────────────┘  │  │  │
│  │  │                                  │  │  │
│  │  │  ┌───────────────────────────┐  │  │  │
│  │  │  │   Cloudflare Tunnel       │  │  │  │
│  │  │  └───────────────────────────┘  │  │  │
│  │  └─────────────────────────────────┘  │  │
│  └───────────────────────────────────────┘  │
└─────────────────────────────────────────────┘
              │
              ▼
┌─────────────────────────────────────────────┐
│              Cloudflare                      │
│                                             │
│   kronos.letsdoitsmartly.com                │
│                                             │
└─────────────────────────────────────────────┘
              │
              ▼
        ┌───────────┐
        │  Users    │
        └───────────┘
```

---

*Last updated: January 8, 2026*
