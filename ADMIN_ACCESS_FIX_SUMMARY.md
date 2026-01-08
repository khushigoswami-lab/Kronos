# Admin Access Fix - Complete Summary

## Problem
Admin pages redirected to login even when logged in as Superadmin in production.

**Symptoms:**
- User could successfully login at `https://kronos.letsdoitsmartly.com/login`
- After login, redirected to `/traffic-lights` dashboard (working)
- When navigating to `/admin`, immediately redirected back to `/login`
- Issue persisted even in incognito mode and after clearing cookies

## Root Cause Analysis

### Investigation Process

1. **Initial Hypothesis**: NEXTAUTH_URL misconfiguration
   - ✅ FIXED: Changed from `http://192.168.2.25:3000` to `https://kronos.letsdoitsmartly.com`
   - Result: Did not resolve the issue

2. **Second Hypothesis**: Wrong user account
   - User was testing with `kronos@bni-tlr.com` (CHAPTER_ADMIN)
   - Switched to `admin@bni-tlr.com` (SUPER_ADMIN)
   - Result: Did not resolve the issue

3. **Third Hypothesis**: Corrupted password
   - ✅ FIXED: Reset password to `Admin123!` using bcrypt in Node.js
   - Result: Login worked, but admin access still failed

4. **Added Diagnostic Logging**
   - Added debug logs to middleware `authorized` callback
   - **FOUND THE ROOT CAUSE**:
     ```javascript
     isLoggedIn: true,
     userEmail: 'admin@bni-tlr.com',
     userRole: undefined,  // ← PROBLEM!
     ```

### The Actual Root Cause

**Missing JWT and Session Callbacks in auth.config.ts**

The middleware uses `auth.config.ts` (edge-compatible configuration), which had the `authorized` callback but was **missing the `jwt` and `session` callbacks**.

The full `auth.ts` configuration had these callbacks:
```typescript
// auth.ts - server-side only
callbacks: {
  async jwt({ token, user }) {
    if (user) {
      token.role = user.role; // ← This was only in auth.ts
    }
    return token;
  },
  async session({ session, token }) {
    if (session.user) {
      session.user.role = token.role; // ← This was only in auth.ts
    }
    return session;
  }
}
```

But `auth.config.ts` (used by middleware) only had:
```typescript
// auth.config.ts - edge-compatible, used by middleware
callbacks: {
  authorized({ auth, request }) {
    // Checking auth?.user?.role, but role was undefined!
    if (pathname.startsWith("/admin")) {
      return auth?.user?.role === "SUPER_ADMIN"; // ← Always failed
    }
  }
}
```

**Why this happened:**
- NextAuth.js v5 requires separate configurations for edge (middleware) and server
- The `jwt` and `session` callbacks were only in `auth.ts` (server-side)
- Middleware couldn't see the role property because it wasn't being added to the JWT/session in the edge-compatible config

## The Solution

**Added JWT and session callbacks to auth.config.ts:**

```typescript
// auth.config.ts
export const authConfig: NextAuthConfig = {
  callbacks: {
    // ✅ ADDED: JWT callback (edge-compatible)
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.chapterId = user.chapterId;
        token.firstName = user.firstName;
        token.lastName = user.lastName;
      }
      return token;
    },
    // ✅ ADDED: Session callback (edge-compatible)
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as "SUPER_ADMIN" | "CHAPTER_ADMIN";
        session.user.chapterId = token.chapterId as string | null;
        session.user.firstName = token.firstName as string;
        session.user.lastName = token.lastName as string;
      }
      return session;
    },
    // Existing authorized callback (now works correctly)
    authorized({ auth, request }) {
      const isLoggedIn = !!auth?.user;
      const { pathname } = request.nextUrl;

      if (!isLoggedIn) {
        return false;
      }

      // Now auth?.user?.role is correctly populated!
      if (pathname.startsWith("/admin")) {
        return auth?.user?.role === "SUPER_ADMIN";
      }

      return true;
    },
  },
};
```

## Files Modified

### Production Server (192.168.2.25)
1. **~/bni-tlr/.env** - Updated NEXTAUTH_URL
2. **~/bni-tlr/src/lib/auth.config.ts** - Added jwt and session callbacks

### Local Repository
1. **[src/lib/auth.config.ts](d:\Projects\GoGreen\src\lib\auth.config.ts)** - Added jwt and session callbacks
2. **[tests/prod-admin-access.spec.ts](d:\Projects\GoGreen\tests\prod-admin-access.spec.ts)** - Created comprehensive test

## Verification

### Automated Test Results
```bash
npx playwright test prod-admin-access.spec.ts

=== ✅ ALL TESTS PASSED ===
Super Admin can:
  - Login successfully
  - Access /admin page
  - Access /admin/users page
  - Session persists across pages
```

### Production Logs (Before Fix)
```
userRole: undefined,
isSuperAdmin: false,
→ Redirected to login ❌
```

### Production Logs (After Fix)
```
userEmail: 'admin@bni-tlr.com',
userRole: 'SUPER_ADMIN',
isSuperAdmin: true,
→ Admin access granted ✅
```

## Credentials

**Super Admin Login:**
- Email: `admin@bni-tlr.com`
- Password: `Admin123!`
- Role: `SUPER_ADMIN`
- Access: Full admin dashboard

**Chapter Admin Login:**
- Email: `kronos@bni-tlr.com`
- Password: `Kronos@123`
- Role: `CHAPTER_ADMIN`
- Access: Traffic lights dashboard only (no admin access)

## Deployment

**Production Environment:**
- Server: 192.168.2.25 (Ubuntu Desktop in Hyper-V)
- Access: `https://kronos.letsdoitsmartly.com` (Cloudflare Tunnel)
- Deployment: Docker Compose
- Containers: `bni-tlr-app-1` (Next.js), `bni-tlr-db-1` (PostgreSQL 15)

**Deployment Steps:**
```bash
# Copy updated file to production
scp src/lib/auth.config.ts bni@192.168.2.25:~/bni-tlr/src/lib/auth.config.ts

# Rebuild and restart containers
ssh bni@192.168.2.25 'cd ~/bni-tlr && docker compose down && docker compose up -d --build'

# Verify containers are running
ssh bni@192.168.2.25 'docker ps'
```

## Testing Instructions

### Manual Testing
1. Open browser in incognito mode
2. Navigate to `https://kronos.letsdoitsmartly.com/login`
3. Login with Super Admin credentials
4. Click "Admin Dashboard" or navigate to `/admin`
5. **Expected**: Admin dashboard loads successfully
6. Navigate to `/admin/users`, `/admin/chapters`, etc.
7. **Expected**: All admin pages load without redirect

### Automated Testing
```bash
# Run from project root
npx playwright test prod-admin-access.spec.ts --project=chromium

# Expected output:
# ✅ Super Admin should login and access admin pages
# ✅ Should see debug logs for admin access
# 2 passed
```

## Key Learnings

1. **NextAuth.js v5 Split Configuration**:
   - Middleware uses `auth.config.ts` (edge-compatible)
   - Server routes use `auth.ts` (full Node.js features)
   - Callbacks must be duplicated in both files if needed by both

2. **Diagnostic Logging is Essential**:
   - Added logging revealed `userRole: undefined` immediately
   - Without logging, would have continued guessing

3. **Systematic Debugging Works**:
   - Multiple hypothesis testing
   - Evidence gathering at each layer
   - Root cause found through methodical investigation

## Related Files

- [src/lib/auth.ts](d:\Projects\GoGreen\src\lib\auth.ts) - Full NextAuth config (server-side)
- [src/lib/auth.config.ts](d:\Projects\GoGreen\src\lib\auth.config.ts) - Edge-compatible config (middleware)
- [src/middleware.ts](d:\Projects\GoGreen\src\middleware.ts) - Next.js middleware using auth.config
- [src/app/admin/layout.tsx](d:\Projects\GoGreen\src\app\admin\layout.tsx) - Server-side admin guard
- [src/types/next-auth.d.ts](d:\Projects\GoGreen\src\types\next-auth.d.ts) - TypeScript type extensions

## Status

✅ **RESOLVED** - Admin dashboard is now fully accessible for Super Admin users.

**Date Fixed**: January 7, 2026
**Deployment**: Production (https://kronos.letsdoitsmartly.com)
**Verified**: Automated tests + manual testing
