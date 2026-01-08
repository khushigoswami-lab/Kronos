# Sprint 8: Polish & Multi-Chapter

**Duration:** Weeks 15-16
**Sprint Goal:** Final polish, per-chapter customization, responsive design fixes, and production deployment preparation.

---

## Sprint Overview

| Metric | Value |
|--------|-------|
| Total Work Packages | 7 |
| Estimated Hours | 32 |
| Priority Focus | Polish & Deployment |

---

## Work Packages

### WP-8.1: Per-Chapter Scoring Rules
**Type:** User Story
**Priority:** P0 (Blocker)
**Estimate:** 4 hours

**User Story:**
*As a super admin, I want to set custom scoring rules for specific chapters so that different regions can have different thresholds if needed.*

**Tasks:**
- [ ] Add "Use Custom Rules" toggle in chapter settings
- [ ] When toggled ON:
  - Copy global rules as starting point
  - Show scoring rules editor
  - Allow editing all thresholds
- [ ] When toggled OFF:
  - Use global rules (default behavior)
  - Hide custom editor
- [ ] Create chapter scoring rules UI:
  - Display all 7 metrics with current thresholds
  - Inline editing of threshold values
  - Add/remove threshold rows
  - Reset to global defaults button
- [ ] Save chapter-specific rules to database
- [ ] Update score calculator to check:
  1. Chapter has custom rules? → Use them
  2. No custom rules? → Use global defaults
- [ ] Show indicator on chapter card when using custom rules

**Acceptance Criteria:**
- [ ] Chapter can opt into custom thresholds
- [ ] Custom rules save correctly
- [ ] Scores calculate with correct rules (custom or global)
- [ ] Can reset to global defaults
- [ ] Changes trigger score recalculation

**Files to Create/Modify:**
- `src/app/(dashboard)/settings/page.tsx`
- `src/components/forms/ChapterScoringRulesForm.tsx`
- `src/lib/scoring/calculator.ts` (update rule lookup)
- `src/hooks/useScoringRules.ts`

---

### WP-8.2: Settings Page
**Type:** User Story
**Priority:** P1 (High)
**Estimate:** 4 hours

**User Story:**
*As a chapter admin, I want to update my profile and view chapter settings so that my account is configured correctly.*

**Tasks:**
- [ ] Create comprehensive settings page with tabs:

**Tab 1: Profile**
- Display current user info
- Change password form:
  - Current password
  - New password (min 8 chars, 1 uppercase, 1 number)
  - Confirm new password
- First name / Last name (editable)

**Tab 2: Chapter Info** (view-only for chapter admin, editable for super admin)
- Chapter name
- Membership fee (for TYFCB calculation)
- Currency
- Timezone
- Status
- Created date

**Tab 3: Scoring Rules** (view for chapter admin, edit for super admin)
- Display current rules
- "Using: Global Defaults" or "Using: Custom Rules"
- For super admin: Link to edit

**Tab 4: Import Mappings**
- Show saved column mappings
- Delete / Edit mappings
- Set default mapping

- [ ] Implement password change API:
  - `POST /api/v1/auth/change-password`
  - Validate current password
  - Hash and save new password
- [ ] Add toast notifications for save success/error

**Acceptance Criteria:**
- [ ] Users can change their password
- [ ] Password validation works
- [ ] Chapter info displays correctly
- [ ] Scoring rules viewable
- [ ] Import mappings manageable

**Files to Create/Modify:**
- `src/app/(dashboard)/settings/page.tsx`
- `src/components/settings/ProfileTab.tsx`
- `src/components/settings/ChapterInfoTab.tsx`
- `src/components/settings/ScoringRulesTab.tsx`
- `src/components/settings/ImportMappingsTab.tsx`
- `src/components/forms/PasswordChangeForm.tsx`
- `src/app/api/auth/change-password/route.ts`

---

### WP-8.3: Responsive Design Polish
**Type:** Technical Task
**Priority:** P0 (Blocker)
**Estimate:** 6 hours

**Description:**
Ensure all pages work well on tablet and mobile devices.

**Tasks:**
- [ ] Audit all pages at breakpoints:
  - Desktop: 1280px, 1024px
  - Tablet: 768px
  - Mobile: 640px, 375px
- [ ] Traffic Lights table fixes:
  - Horizontal scroll container
  - Sticky first column (member name)
  - Smaller font size on mobile
  - Compact score cells
- [ ] Evolution grid fixes:
  - Horizontal scroll
  - Sticky member name column
  - Abbreviated month names (J, F, M, ...)
- [ ] Charts fixes:
  - Responsive container sizing
  - Legend placement (below on mobile)
  - Touch-friendly tooltips
- [ ] Sidebar fixes:
  - Hamburger menu on mobile
  - Slide-out drawer
  - Close on navigation
  - Overlay background
- [ ] Forms fixes:
  - Full-width inputs
  - Stack fields vertically
  - Larger touch targets (44px min)
- [ ] Dialog/Modal fixes:
  - Full-screen on mobile
  - Proper padding
  - Scrollable content
- [ ] Test all touch interactions

**Acceptance Criteria:**
- [ ] No horizontal page overflow
- [ ] Tables scroll horizontally
- [ ] Navigation works on mobile
- [ ] Touch targets >= 44px
- [ ] Forms usable on mobile
- [ ] Charts readable on small screens

**Files to Modify:**
- Multiple component files for responsive Tailwind classes
- `src/components/layout/Sidebar.tsx`
- `src/components/layout/MobileNav.tsx` (create)

---

### WP-8.4: Error Handling & Loading States
**Type:** Technical Task
**Priority:** P1 (High)
**Estimate:** 4 hours

**Description:**
Implement consistent error handling and loading states across the app.

**Tasks:**
- [ ] Create global error boundary:
  ```typescript
  // src/components/shared/ErrorBoundary.tsx
  class ErrorBoundary extends Component {
    // Catch errors, show fallback UI
    // Log to console (or future: Sentry)
    // "Try Again" button to reset
  }
  ```
- [ ] Create consistent error message component:
  - Red alert box
  - Error icon
  - Message text
  - Optional retry button
- [ ] Add skeleton loading states:
  - Table skeleton (rows of grey bars)
  - Chart skeleton (grey rectangle)
  - Card skeleton
  - Form skeleton
- [ ] Implement error handling in API calls:
  - Show toast for transient errors
  - Keep previous data while refetching
  - Clear error on success
- [ ] Create 404 page:
  - Friendly message
  - Link to dashboard
- [ ] Handle session expiry:
  - Detect 401 responses
  - Redirect to login
  - Show "Session expired" message

**Acceptance Criteria:**
- [ ] Errors don't crash the app
- [ ] Error messages are user-friendly
- [ ] Loading states display during fetches
- [ ] 404 page for invalid routes
- [ ] Session expiry handled gracefully

**Files to Create:**
- `src/components/shared/ErrorBoundary.tsx`
- `src/components/shared/ErrorMessage.tsx`
- `src/components/shared/TableSkeleton.tsx`
- `src/components/shared/ChartSkeleton.tsx`
- `src/components/shared/CardSkeleton.tsx`
- `src/app/not-found.tsx`
- `src/lib/api-client.ts` (update error handling)

---

### WP-8.5: Super Admin Global Panel
**Type:** User Story
**Priority:** P1 (High)
**Estimate:** 4 hours

**User Story:**
*As a super admin, I want a global overview and settings panel so that I can manage all chapters efficiently.*

**Tasks:**
- [ ] Create admin dashboard: `src/app/admin/page.tsx`
- [ ] Overview section:
  - Total chapters (active/inactive)
  - Total members across all chapters
  - Total users (admins)
  - Recent imports (last 7 days)
- [ ] Chapters quick stats:
  - Table: Chapter name, Members, Avg Score, Last Import
  - Sort by any column
  - Quick link to chapter dashboard
- [ ] Create global settings page: `src/app/admin/global-settings/page.tsx`
- [ ] Global settings:
  - Default membership fee
  - Default currency
  - Default timezone
  - Session timeout duration
- [ ] Global scoring rules editor (full access)
- [ ] System info:
  - App version
  - Database status
  - Last backup (future)

**Acceptance Criteria:**
- [ ] Admin dashboard shows overview stats
- [ ] All chapters visible in one view
- [ ] Global settings editable
- [ ] Global scoring rules editable
- [ ] Changes apply to new chapters

**Files to Create:**
- `src/app/admin/page.tsx`
- `src/app/admin/global-settings/page.tsx`
- `src/components/admin/AdminOverview.tsx`
- `src/components/admin/ChaptersOverviewTable.tsx`
- `src/components/admin/GlobalSettingsForm.tsx`

---

### WP-8.6: Production Deployment Setup
**Type:** Technical Task
**Priority:** P0 (Blocker)
**Estimate:** 4 hours

**Description:**
Prepare application for production deployment on VPS.

**Tasks:**
- [ ] Create Dockerfile:
  ```dockerfile
  FROM node:20-alpine AS builder
  WORKDIR /app
  COPY package*.json ./
  RUN npm ci
  COPY . .
  RUN npx prisma generate
  RUN npm run build

  FROM node:20-alpine AS runner
  WORKDIR /app
  ENV NODE_ENV production
  COPY --from=builder /app/public ./public
  COPY --from=builder /app/.next/standalone ./
  COPY --from=builder /app/.next/static ./.next/static
  COPY --from=builder /app/prisma ./prisma

  EXPOSE 3000
  CMD ["node", "server.js"]
  ```
- [ ] Create docker-compose.yml:
  ```yaml
  version: '3.8'
  services:
    app:
      build: .
      ports:
        - "3000:3000"
      environment:
        - DATABASE_URL=postgresql://user:pass@db:5432/bni_tlr
        - NEXTAUTH_URL=${NEXTAUTH_URL}
        - NEXTAUTH_SECRET=${NEXTAUTH_SECRET}
      depends_on:
        - db
    db:
      image: postgres:15-alpine
      volumes:
        - postgres_data:/var/lib/postgresql/data
      environment:
        - POSTGRES_USER=user
        - POSTGRES_PASSWORD=pass
        - POSTGRES_DB=bni_tlr
  volumes:
    postgres_data:
  ```
- [ ] Create nginx.conf for reverse proxy:
  ```nginx
  server {
    listen 80;
    server_name yourdomain.com;
    return 301 https://$server_name$request_uri;
  }
  server {
    listen 443 ssl;
    server_name yourdomain.com;

    ssl_certificate /etc/letsencrypt/live/yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/yourdomain.com/privkey.pem;

    location / {
      proxy_pass http://localhost:3000;
      proxy_http_version 1.1;
      proxy_set_header Upgrade $http_upgrade;
      proxy_set_header Connection 'upgrade';
      proxy_set_header Host $host;
      proxy_cache_bypass $http_upgrade;
    }
  }
  ```
- [ ] Create .env.production.example:
  ```env
  DATABASE_URL=postgresql://user:password@localhost:5432/bni_tlr
  NEXTAUTH_URL=https://yourdomain.com
  NEXTAUTH_SECRET=generate-a-secure-secret
  ```
- [ ] Create health check endpoint:
  ```typescript
  // GET /api/health
  return { status: 'ok', timestamp: new Date().toISOString() }
  ```
- [ ] Update next.config.js for standalone output:
  ```javascript
  module.exports = {
    output: 'standalone',
  }
  ```
- [ ] Document deployment steps in README

**Acceptance Criteria:**
- [ ] `docker-compose up` starts full stack
- [ ] App accessible via nginx
- [ ] Database persists on restart
- [ ] Health endpoint responds
- [ ] README has deployment instructions

**Files to Create:**
- `docker/Dockerfile`
- `docker/docker-compose.yml`
- `docker/docker-compose.prod.yml`
- `docker/nginx.conf`
- `.env.production.example`
- `src/app/api/health/route.ts`
- Update `next.config.js`
- Update `README.md`

---

### WP-8.7: Final Testing & Bug Fixes
**Type:** Technical Task
**Priority:** P0 (Blocker)
**Estimate:** 6 hours

**Description:**
Comprehensive end-to-end testing and bug fixing.

**Tasks:**
- [ ] Test all user flows end-to-end:

**Flow 1: New Chapter Setup**
1. Super admin login
2. Create chapter
3. Create chapter admin
4. Chapter admin login
5. Add members
6. Verify dashboard shows empty state

**Flow 2: Data Import**
1. Chapter admin login
2. Navigate to Upload
3. Select report type and month
4. Upload CSV
5. Map columns
6. Preview data
7. Confirm import
8. Verify Traffic Lights shows data

**Flow 3: View Reports**
1. Traffic Lights: Sorting, filtering, pagination
2. Evolution Report: Year selector, trend indicators
3. Summary: All charts render
4. Scoring System: View thresholds
5. Export: CSV and PDF

**Flow 4: Admin Functions**
1. Edit chapter settings
2. Edit global scoring rules
3. Reset user password
4. Deactivate member

- [ ] Cross-browser testing:
  - Chrome (latest)
  - Firefox (latest)
  - Safari (latest)
  - Edge (latest)
- [ ] Mobile browser testing:
  - iOS Safari
  - Chrome on Android
- [ ] Performance audit:
  - Lighthouse score target: > 80
  - First Contentful Paint < 2s
  - Time to Interactive < 4s
- [ ] Security checklist:
  - No sensitive data in client bundle
  - API routes check authentication
  - SQL injection prevented
  - XSS prevented
  - CSRF protected
- [ ] Fix discovered bugs
- [ ] Code cleanup:
  - Remove console.logs
  - Remove unused imports
  - Format all files

**Acceptance Criteria:**
- [ ] All user flows work without errors
- [ ] No console errors in production build
- [ ] Lighthouse performance > 80
- [ ] Cross-browser compatible
- [ ] Mobile-friendly
- [ ] Security audit passed

---

## Sprint Deliverables Summary

| Work Package | Est. Hours | Deliverable |
|--------------|------------|-------------|
| WP-8.1 | 4h | Per-chapter scoring rules |
| WP-8.2 | 4h | Settings page |
| WP-8.3 | 6h | Responsive design |
| WP-8.4 | 4h | Error handling & loading |
| WP-8.5 | 4h | Super admin panel |
| WP-8.6 | 4h | Production deployment |
| WP-8.7 | 6h | Testing & bug fixes |
| **Total** | **32h** | |

---

## Sprint Definition of Done

- [ ] Per-chapter scoring customization works
- [ ] Settings page complete with all tabs
- [ ] All pages responsive (mobile-friendly)
- [ ] Error states handled gracefully
- [ ] Loading states display correctly
- [ ] Super admin dashboard complete
- [ ] Docker deployment working
- [ ] All core flows tested
- [ ] No critical bugs remaining
- [ ] Ready for production launch

---

## Production Launch Checklist

### Pre-Launch
- [ ] All features implemented and tested
- [ ] No critical bugs
- [ ] Performance acceptable
- [ ] Security review completed
- [ ] Backup strategy in place
- [ ] Monitoring setup (optional: Sentry)

### Launch Day
- [ ] Deploy to production server
- [ ] Run database migrations
- [ ] Seed super admin account
- [ ] Verify health endpoint
- [ ] Test login flow
- [ ] Test one import flow
- [ ] Enable SSL certificate

### Post-Launch
- [ ] Monitor error logs
- [ ] Monitor performance
- [ ] Gather user feedback
- [ ] Plan next iteration
