# Sprint 2: Core Data Management

**Duration:** Weeks 3-4
**Sprint Goal:** Complete CRUD operations for chapters and members. Super admin can create chapters and chapter admins. Chapter admins can manage their members.
**Status:** COMPLETED

---

## Sprint Overview

| Metric | Value |
|--------|-------|
| Total Work Packages | 6 |
| Estimated Hours | 27 |
| Priority Focus | Chapters & Members CRUD |

---

## Work Packages

### WP-2.1: Chapter API Endpoints
**Type:** Technical Task
**Priority:** P0 (Blocker)
**Estimate:** 4 hours
**Status:** COMPLETED

**Description:**
Implement RESTful API endpoints for chapter management.

**Tasks:**
- [x] Create `GET /api/chapters` - List all chapters (super_admin only)
  - Query params: `status`, `page`, `limit`, `search`
  - Returns: paginated list with member counts
- [x] Create `POST /api/chapters` - Create chapter (super_admin only)
  - Auto-generate slug from name
  - Validate unique slug
- [x] Create `GET /api/chapters/:id` - Get chapter details
  - Include member count, admin count
- [x] Create `PUT /api/chapters/:id` - Update chapter
  - Cannot change slug once created
- [x] Create `DELETE /api/chapters/:id` - Soft delete chapter
  - Set status to INACTIVE
- [x] Implement request validation with Zod schemas
- [x] Add permission checks (super_admin only for create/delete)

**Acceptance Criteria:**
- [x] All CRUD operations work via API
- [x] Proper error responses for unauthorized access
- [x] Slug is unique and URL-safe
- [x] Validation errors return clear messages

**Files Created:**
- `src/app/api/chapters/route.ts`
- `src/app/api/chapters/[id]/route.ts`
- `src/lib/validations/chapter.ts`

---

### WP-2.2: Chapter Management UI (Super Admin)
**Type:** User Story
**Priority:** P0 (Blocker)
**Estimate:** 6 hours
**Status:** COMPLETED

**User Story:**
*As a super admin, I want to create and manage chapters so that I can onboard new BNI chapters to the platform.*

**Tasks:**
- [x] Create admin layout: `src/app/admin/layout.tsx` (super_admin guard)
- [x] Create chapters list page: `src/app/admin/chapters/page.tsx`
  - Table with: Name, Slug, Members count, Status, Created, Actions
  - "Add Chapter" button opens dialog
  - Search by name
  - Filter by status
- [x] Create chapter form dialog component:
  - Name (required, min 3 chars)
  - Membership fee (required, number >= 0)
  - Currency (dropdown: USD, INR, GBP, EUR)
  - Timezone (dropdown with common timezones)
- [x] Create chapter detail/edit page: `src/app/admin/chapters/[id]/page.tsx`
  - Display chapter info
  - List of chapter admins
  - Quick stats (members, scores)
- [x] Implement TanStack Query hooks for data fetching
- [x] Add toast notifications for success/error

**Acceptance Criteria:**
- [x] Super admin can view list of all chapters
- [x] Super admin can create new chapter with form validation
- [x] Super admin can edit existing chapter
- [x] Super admin can deactivate chapter (soft delete)
- [x] Search and filter work correctly
- [x] Loading states display during API calls

**Files Created:**
- `src/app/admin/layout.tsx`
- `src/app/admin/page.tsx` (admin dashboard)
- `src/app/admin/chapters/page.tsx`
- `src/app/admin/chapters/[id]/page.tsx`
- `src/components/forms/ChapterForm.tsx`
- `src/hooks/useChapters.ts`

---

### WP-2.3: Member API Endpoints
**Type:** Technical Task
**Priority:** P0 (Blocker)
**Estimate:** 4 hours
**Status:** COMPLETED

**Description:**
Implement RESTful API endpoints for member management within chapters.

**Tasks:**
- [x] Create `GET /api/chapters/:chapterId/members` - List members
  - Query params: `status`, `page`, `limit`, `search`
  - Returns: paginated list with basic info
- [x] Create `POST /api/chapters/:chapterId/members` - Add member
  - Validate email unique within chapter
  - Set default status to ACTIVE
- [x] Create `GET /api/chapters/:chapterId/members/:id` - Get member details
  - Include latest scores if available
- [x] Create `PUT /api/chapters/:chapterId/members/:id` - Update member
- [x] Create `DELETE /api/chapters/:chapterId/members/:id` - Remove member
  - Soft delete (set status to INACTIVE)
- [x] Implement pagination with cursor or offset
- [x] Add permission checks:
  - Chapter admin: own chapter only
  - Super admin: any chapter

**Acceptance Criteria:**
- [x] Chapter admin can only access their own chapter's members
- [x] Super admin can access any chapter's members
- [x] Pagination works correctly
- [x] Email uniqueness enforced within chapter
- [x] Search by name/email works

**Files Created:**
- `src/app/api/chapters/[chapterId]/members/route.ts`
- `src/app/api/chapters/[chapterId]/members/[id]/route.ts`
- `src/lib/validations/member.ts`

---

### WP-2.4: Member Management UI
**Type:** User Story
**Priority:** P0 (Blocker)
**Estimate:** 6 hours
**Status:** COMPLETED

**User Story:**
*As a chapter admin, I want to add and manage members in my chapter so that I can track their TLR scores.*

**Tasks:**
- [x] Create members page: `src/app/(dashboard)/members/page.tsx`
  - Table with: Name, Email, Company, Category, Status, Join Date, Actions
  - "Add Member" button opens dialog
  - Search by name/email/company
  - Filter by status (Active, Inactive, On Leave)
  - Sortable columns
- [x] Create member form dialog component:
  - First name (required)
  - Last name (required)
  - Email (required, valid email format)
  - Company (required)
  - Category (required, e.g., "Real Estate Agent")
  - Join date (date picker, defaults to today)
  - Status (dropdown)
- [x] Create member detail page: `src/app/(dashboard)/members/[id]/page.tsx`
  - Display member info
  - Show latest scores (placeholder for now)
  - Edit button to open form
  - Status change actions
- [ ] Implement bulk actions (optional): Select multiple → Deactivate
- [ ] Add CSV export of members list

**Acceptance Criteria:**
- [x] Chapter admin can view their members list
- [x] Chapter admin can add new member with validation
- [x] Chapter admin can edit member details
- [x] Chapter admin can change member status
- [x] Search and filter work correctly
- [x] Table is sortable

**Files Created:**
- `src/app/(dashboard)/members/page.tsx`
- `src/app/(dashboard)/members/[id]/page.tsx`
- `src/components/forms/MemberForm.tsx`
- `src/hooks/useMembers.ts`

**Notes:** Bulk actions and CSV export deferred to later sprint as optional features.

---

### WP-2.5: User Management (Chapter Admins)
**Type:** User Story
**Priority:** P1 (High)
**Estimate:** 4 hours
**Status:** COMPLETED

**User Story:**
*As a super admin, I want to create chapter admin accounts so that chapter leaders can access their dashboard.*

**Tasks:**
- [x] Create users management page: `src/app/admin/users/page.tsx`
  - Table with: Name, Email, Role, Chapter, Status, Last Login, Actions
  - "Add User" button opens dialog
  - Filter by role, chapter, status
- [x] Create user form dialog component:
  - Email (required, unique)
  - First name (required)
  - Last name (required)
  - Role (dropdown: chapter_admin)
  - Chapter (dropdown, required for chapter_admin)
  - Generate random temporary password
- [x] Create `POST /api/users` endpoint
  - Hash password
  - Send welcome email with credentials (placeholder)
- [x] Create `PUT /api/users/:id` endpoint
  - Update user details
  - Reset password option
- [x] Implement password reset functionality
  - Generate new temporary password
  - Display to admin for secure transmission

**Acceptance Criteria:**
- [x] Super admin can create chapter admin accounts
- [x] New users can log in with generated credentials
- [x] Super admin can reset user passwords
- [x] Super admin can deactivate users
- [x] Users are assigned to specific chapters

**Files Created:**
- `src/app/admin/users/page.tsx`
- `src/app/api/users/route.ts`
- `src/app/api/users/[id]/route.ts`
- `src/components/forms/UserForm.tsx`
- `src/lib/validations/user.ts`
- `src/hooks/useUsers.ts`

---

### WP-2.6: Chapter Context & Selector
**Type:** Technical Task
**Priority:** P1 (High)
**Estimate:** 3 hours
**Status:** COMPLETED

**Description:**
Implement chapter context for super admin to switch between chapters when viewing dashboards.

**Tasks:**
- [x] Create ChapterContext provider:
  ```typescript
  interface ChapterContextValue {
    selectedChapter: Chapter | null;
    selectedChapterId: string | null;
    setSelectedChapter: (chapter: Chapter) => void;
    isLoading: boolean;
    isSuperAdmin: boolean;
  }
  ```
- [x] For super_admin: Show chapter selector dropdown in sidebar
  - Fetch all chapters on load
  - Display current selection
  - Allow switching
- [x] For chapter_admin: Auto-select their assigned chapter
  - No selector shown
  - Context pre-populated from session
- [x] Persist selected chapter in session storage
  - Restore on page refresh
- [x] Update all data-fetching hooks to use selected chapter ID

**Acceptance Criteria:**
- [x] Super admin can switch between chapters
- [x] Chapter admin sees only their chapter (no selector)
- [x] All dashboard data reflects selected chapter
- [x] Chapter selection persists on page refresh
- [x] Context updates trigger data refetch

**Files Created:**
- `src/contexts/ChapterContext.tsx`
- `src/components/layout/ChapterSelector.tsx`
- Updated `src/app/providers.tsx`
- Updated `src/components/layout/Sidebar.tsx`

---

## Sprint Deliverables Summary

| Work Package | Est. Hours | Deliverable | Status |
|--------------|------------|-------------|--------|
| WP-2.1 | 4h | Chapter API endpoints | DONE |
| WP-2.2 | 6h | Chapter management UI | DONE |
| WP-2.3 | 4h | Member API endpoints | DONE |
| WP-2.4 | 6h | Member management UI | DONE |
| WP-2.5 | 4h | User management | DONE |
| WP-2.6 | 3h | Chapter context/selector | DONE |
| **Total** | **27h** | | **100%** |

---

## Sprint Definition of Done

- [x] Super admin can create/edit/delete chapters
- [x] Super admin can create chapter admin accounts
- [x] Chapter admin can manage members in their chapter
- [x] Chapter selector works for super admin
- [x] All forms validate input properly
- [x] API returns proper error responses
- [x] Loading states display correctly
- [x] No console errors

---

## Dependencies

- Sprint 1 completed (auth, database, layout)
- At least one chapter seeded for testing

---

## Test Scenarios

### Chapter Management
1. Create new chapter with valid data → Success ✓
2. Create chapter with duplicate slug → Error (auto-generates unique suffix) ✓
3. Edit chapter membership fee → Updates correctly ✓
4. Deactivate chapter → Status changes to inactive ✓

### Member Management
1. Add member with valid data → Success ✓
2. Add member with duplicate email → Error ✓
3. Search members by name → Returns matching results ✓
4. Filter by status → Shows only matching members ✓

### User Management
1. Create chapter admin → Can log in and see assigned chapter ✓
2. Reset password → New password generated and displayed ✓
3. Deactivate user → Status changed to INACTIVE ✓

---

## Technical Notes

### Issues Resolved During Implementation
1. **Zod v4 API changes:** `z.record()` requires two arguments (key schema, value schema)
2. **Prisma JSON type:** Settings field cast to `Prisma.InputJsonValue`
3. **Type inference:** Used `z.input<>` instead of `z.infer<>` for optional fields with defaults
4. **Form number fields:** Used `valueAsNumber: true` with `z.number()` instead of `z.coerce.number()`
5. **Google Fonts timeout:** Switched to system font stack for reliability
