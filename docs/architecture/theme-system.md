# App Theme System (Dark/Light)

> Implemented 2026-04-03. All pages converted from hardcoded colors to CSS variable tokens.

## Status

Complete. All 66+ files converted from hardcoded colors to CSS variable tokens.

## What exists

- Rewrote `globals.css` with BNI-official color tokens (`#CF202E` red, corporate dark mode)
- Status tokens (`--status-info-*`, `--status-success-*`, `--status-warning-*`, `--status-error-*`)
- Chart tokens (`--chart-line`, `--chart-grid`, `--chart-text`) with `getCssVar()` runtime helper
- Ranking tokens (`--rank-gold`, `--rank-silver`, `--rank-bronze`)
- ThemeToggle moved from sidebar footer to header (right side)
- Floating ThemeToggle on public pages (scores, profile form) via PublicThemeToggle component
- ~500 hardcoded Tailwind color classes replaced across all pages and components
- All `dark:` prefix overrides deleted — CSS variables handle switching automatically
- Traffic light colors remain theme-independent (same hex in both modes)
- PDF/email exports excluded (they need hardcoded hex)

## Key files

- `src/app/globals.css` — All token definitions (`:root` light + `.dark` dark)
- `src/lib/constants/colors.ts` — `getCssVar()` and `getChartColors()` for Recharts
- `src/app/public/[token]/PublicThemeToggle.tsx` — Floating toggle for public pages
- `src/app/profile/[token]/PublicThemeToggle.tsx` — Floating toggle for profile pages
- `docs/plans/2026-04-03-dark-light-theme-system.md` — Full implementation plan

## How new components should use it

Theme follows system preference by default. Toggle in header switches between light/dark. All new components should use semantic tokens only (`bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`, etc.) — never hardcoded Tailwind colors.
