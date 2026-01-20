# Contributing to Kronos BNI-TLR

Thank you for contributing to the BNI Traffic Lights Report (TLR) system! This guide will help you understand our development workflow and best practices.

## Table of Contents
- [Branch Strategy](#branch-strategy)
- [Development Workflow](#development-workflow)
- [Commit Guidelines](#commit-guidelines)
- [Pull Request Process](#pull-request-process)
- [Deployment Process](#deployment-process)
- [Code Standards](#code-standards)

---

## Branch Strategy

We maintain a **2-branch + feature** workflow:

### Long-Lived Branches (Never Delete)

**1. `main` - Production Branch**
- Always stable and deployable
- Protected branch (requires PR approval)
- Automatically deploys to production
- Only merge from `develop` via PR

**2. `develop` - Integration Branch**
- Active development happens here
- All features merge here first
- Should always be in working state
- Regularly synced with `main`

### Short-Lived Branches (Delete After Merge)

**Feature Branches** - Created from `develop`, merged back to `develop`

Use these prefixes:
- `feature/` - New features (e.g., `feature/dark-mode`)
- `fix/` - Bug fixes (e.g., `fix/login-error`)
- `docs/` - Documentation (e.g., `docs/api-guide`)
- `chore/` - Maintenance (e.g., `chore/update-deps`)
- `refactor/` - Code refactoring (e.g., `refactor/auth-module`)

---

## Development Workflow

### 1. Starting New Work

```bash
# Ensure you're on develop and up to date
git checkout develop
git pull origin develop

# Create your feature branch
git checkout -b feature/your-feature-name
```

### 2. During Development

```bash
# Make your changes and commit regularly
git add .
git commit -m "feat: add user authentication"

# Push to remote (enables PR creation)
git push origin feature/your-feature-name
```

### 3. Creating Pull Request

**To Develop (for features):**
```bash
gh pr create --base develop --head feature/your-feature-name \
  --title "feat: Add user authentication" \
  --body "Description of changes..."
```

**OR use GitHub UI:**
- Go to https://github.com/developer02-byte/Kronos-BNI-TLR/pulls
- Click "New pull request"
- Base: `develop` ← Compare: `feature/your-feature-name`

### 4. After PR is Merged

```bash
# Switch back to develop
git checkout develop

# Pull the merged changes
git pull origin develop

# Delete your local feature branch
git branch -d feature/your-feature-name

# Delete remote feature branch (if not auto-deleted)
git push origin --delete feature/your-feature-name
```

---

## Commit Guidelines

### Commit Message Format

```
<type>: <subject>

[optional body]

[optional footer]
```

### Types
- `feat:` - New feature
- `fix:` - Bug fix
- `docs:` - Documentation changes
- `style:` - Code style (formatting, missing semicolons, etc.)
- `refactor:` - Code refactoring
- `test:` - Adding or updating tests
- `chore:` - Maintenance tasks (dependencies, build, etc.)
- `perf:` - Performance improvements

### Examples

**Good commits:**
```bash
git commit -m "feat: add password reset functionality"
git commit -m "fix: resolve traffic lights color mapping issue"
git commit -m "docs: update API documentation for scoring endpoints"
git commit -m "chore: upgrade Next.js to 16.x"
```

**Bad commits:**
```bash
git commit -m "updated stuff"
git commit -m "fixed bug"
git commit -m "changes"
```

### Co-Authoring

When pair programming or using AI assistance:
```bash
git commit -m "feat: implement user dashboard

Co-Authored-By: Name <email@example.com>"
```

---

## Pull Request Process

### Before Creating PR

1. **Test locally**
   ```bash
   npm run lint        # Check for linting errors
   npm run type-check  # Check TypeScript types
   npm run build       # Ensure build succeeds
   ```

2. **Update from base branch**
   ```bash
   git fetch origin develop
   git rebase origin/develop
   ```

3. **Push your branch**
   ```bash
   git push origin feature/your-feature-name
   ```

### PR Requirements

**Title Format:**
```
<type>: <Brief description>
```

**Description Template:**
```markdown
## Summary
Brief description of changes

## Changes
- List key changes
- One item per line

## Testing
- [ ] Tested locally
- [ ] No TypeScript errors
- [ ] No linting errors
- [ ] Build succeeds

## Screenshots (if UI changes)
[Add screenshots here]

## Related Issues
Closes #123
```

### PR Review Checklist

- [ ] Code follows project style guidelines
- [ ] Tests added/updated (if applicable)
- [ ] Documentation updated (if needed)
- [ ] No console.log or debug code left
- [ ] No merge conflicts
- [ ] CI/CD checks pass

---

## Deployment Process

### Automated Deployment (Recommended)

We provide automated deployment scripts that handle the entire workflow:

**Linux/Mac:**
```bash
./deploy-auto.sh
```

**Windows (PowerShell):**
```powershell
.\deploy-auto.ps1
```

**Fully Automated (no prompts):**
```bash
./deploy-full-auto.sh
```

### What the Scripts Do

1. ✅ Verify you're on `develop` branch
2. ✅ Sync with remote
3. ✅ Wait for CI to pass
4. ✅ Create or find existing PR (develop → main)
5. ✅ Wait for PR checks to pass
6. ⚠️ Prompt to merge PR (or auto-merge in full-auto mode)
7. ⚠️ Prompt to deploy to production

### Manual Deployment

If you prefer manual control:

**1. Create PR: develop → main**
```bash
gh pr create --base main --head develop \
  --title "Release: [Date/Version]" \
  --body "Summary of changes..."
```

**2. Wait for CI checks to pass**

**3. Merge PR (after approval)**
```bash
gh pr merge <PR_NUMBER> --squash --delete-branch
```

**4. Trigger production deployment**
- Go to: **Actions** → **Deploy to Production**
- Click "Run workflow"
- Type "deploy" to confirm
- Click "Run workflow"

### Deployment Checklist

- [ ] All tests pass on `develop`
- [ ] No known critical bugs
- [ ] Database migrations reviewed (if any)
- [ ] Environment variables updated (if needed)
- [ ] Backup created (automatic)
- [ ] Rollback plan ready

---

## Code Standards

### TypeScript

- Use strict type checking
- Avoid `any` type (use `unknown` if needed)
- Define interfaces for complex objects
- Use type inference when possible

### React Components

- Use functional components with hooks
- Keep components focused and single-purpose
- Extract reusable logic into custom hooks
- Use proper prop types

### Naming Conventions

**Files:**
- Components: `PascalCase.tsx` (e.g., `UserProfile.tsx`)
- Utilities: `kebab-case.ts` (e.g., `format-date.ts`)
- Hooks: `use-*.ts` (e.g., `use-auth.ts`)

**Variables:**
- `camelCase` for variables and functions
- `PascalCase` for components and classes
- `UPPER_SNAKE_CASE` for constants

### Code Organization

```
src/
├── app/              # Next.js app router pages
├── components/       # React components
│   ├── forms/       # Form components
│   ├── layout/      # Layout components
│   └── dashboard/   # Dashboard-specific components
├── lib/             # Utility functions and helpers
│   ├── auth/        # Authentication logic
│   ├── scoring/     # Scoring calculations
│   └── utils/       # General utilities
└── types/           # TypeScript type definitions
```

### Comments

- Write self-documenting code first
- Add comments only when code intent isn't obvious
- Document complex algorithms or business logic
- Keep comments up to date with code changes

**Good comments:**
```typescript
// Calculate rolling 6-month average using pessimistic numerator
// (counts only weeks with data, not total weeks in period)
const average = totalValue / weeksWithData;
```

**Bad comments:**
```typescript
// Add 1 to counter
counter = counter + 1;
```

---

## Getting Help

- **Documentation:** See `/docs` folder for comprehensive guides
- **Issues:** Check existing issues or create a new one
- **Questions:** Ask in team chat or project discussions

### Key Documentation Files

- [README.md](README.md) - Project overview and quick start
- [docs/PRODUCT.md](docs/PRODUCT.md) - Product requirements and features
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) - Technical design and system architecture
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) - Deployment and operations guide
- [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) - Common issues and solutions

---

## Branch Cleanup

### Check for Stale Branches

```bash
# List all remote branches
git branch -r

# List branches merged to develop
git branch -r --merged origin/develop

# List branches merged to main
git branch -r --merged origin/main
```

### Delete Stale Branches

```bash
# Delete remote branch
git push origin --delete branch-name

# Prune deleted remote branches locally
git fetch origin --prune
```

---

## Quick Reference

### Common Commands

```bash
# Start new feature
git checkout develop && git pull && git checkout -b feature/name

# Update feature with develop changes
git fetch origin develop && git rebase origin/develop

# Create PR to develop
gh pr create --base develop --head feature/name

# Deploy to production
./deploy-auto.sh

# Check CI status
gh run list --branch develop --limit 5

# View PR status
gh pr status
```

### Useful Aliases (Optional)

Add to your `~/.gitconfig`:

```ini
[alias]
    co = checkout
    br = branch
    ci = commit
    st = status
    unstage = reset HEAD --
    last = log -1 HEAD
    visual = log --graph --oneline --all
```

---

## Thank You!

Your contributions make this project better. Follow these guidelines to keep our codebase clean, maintainable, and production-ready.

Happy coding! 🚀
