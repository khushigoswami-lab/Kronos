# Member Profile Page — Design Document

**Date:** 2026-04-01
**Author:** Sasha / Claude
**Status:** Approved

## Overview

A public-facing member profile form where BNI members fill in their rich profile data (BNI details, business info, personal details, photos/videos). Submissions go through VP approval before being saved. Data is used for generating BNI presentations (PPT).

## Access Model

- **Public token-based** — uses the same `publicToken` on the Chapter model
- **OTP verification at submit** — member fills form freely, OTP required only when clicking Submit
- **VP approval** — submissions are reviewed with diff view before being applied

## Routes

### Public (no auth)

| Route | Purpose |
|-------|---------|
| `/profile/{token}` | Member selects name from roster → navigates to form |
| `/profile/{token}/{memberId}` | Profile form for a specific member |

### Dashboard (admin auth)

| Route | Purpose |
|-------|---------|
| `/profile-reviews` | List of pending/approved/rejected submissions |
| `/profile-reviews/{submissionId}` | Diff view with approve/reject |

### API

| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/api/public/{token}/members` | Member list for name selector (id, name only) |
| GET | `/api/public/{token}/members/{id}/profile` | Current profile data (pre-fill form) |
| POST | `/api/public/{token}/members/{id}/profile` | Submit profile (creates PENDING submission) |
| POST | `/api/public/{token}/upload` | Upload files, returns file paths |
| POST | `/api/public/{token}/otp/send` | Send OTP to member's email |
| POST | `/api/public/{token}/otp/verify` | Verify OTP, return session token |
| GET | `/api/chapters/{chapterId}/profile-submissions` | List submissions (filterable by status) |
| GET | `/api/chapters/{chapterId}/profile-submissions/{id}` | Submission with diff |
| PUT | `/api/chapters/{chapterId}/profile-submissions/{id}` | Approve or reject |

## Data Model

### MemberProfile (1:1 with Member)

Stores the approved profile data.

```
memberId            String    @id (FK → Member)
displayFirstName    String
displayLastName     String
phone               String?
email               String?   (profile email, may differ from Member.email)
bniCategory         String?
presentingCategory  String?
joinDate            DateTime?
productsServices    String?   (text)
businessDescription String?   (text)
officeAddress       Json?     {line1, line2, area, city, state, country, lat, lng}
companyLogoUrl      String?
videoUrl            String?
productPhotos       String[]  (up to 8 URLs)
photoUrl            String?   (member's photo)
dateOfBirth         DateTime?
maritalStatus       String?   (MARRIED / UNMARRIED)
spouse              Json?     {name, dob, anniversary}
children            Json?     [{name, dob}]
parents             Json?     {motherName, motherDob, fatherName, fatherDob}
residenceAddress    Json?     {line1, line2, area, city, state, country, lat, lng}
createdAt           DateTime
updatedAt           DateTime
```

### ProfileSubmission (audit trail + approval queue)

Every form submission creates a record here.

```
id              String    @id UUID
memberId        String    FK → Member
data            Json      Full form snapshot
files           Json      File paths for uploads in this submission
status          String    PENDING | APPROVED | REJECTED
diff            Json?     Computed: what changed vs current profile
reviewedBy      String?   FK → User (VP who reviewed)
reviewedAt      DateTime?
rejectReason    String?
createdAt       DateTime
```

### ProfileOtp

```
id          String    @id UUID
memberId    String    FK → Member
code        String    6-digit, hashed
expiresAt   DateTime  10 minutes from creation
verified    Boolean   default false
createdAt   DateTime
```

## Form Layout

### Section 1: BNI Details

- **Member's Photo** — upload (JPEG, PNG, WebP, SVG, max 5MB)
- **Name as per BNI Connect** — search/select from roster (how they identify themselves)
- **Display First Name** — text (required)
- **Display Last Name** — text (required)
- **Company Name** — text (required)
- **Phone Number** — text with country code
- **Email Id** — email
- **BNI Category** — text
- **Presenting Category** — text (required)
- **Join Date** — date picker
- **List of Products / Services** — textarea
- **Business Description (Short Bio)** — textarea
- **Office Address** — line1, line2, area, city, state, country + Google Places autocomplete for location (lat/lng)
- **Company Logo** — upload (JPEG, PNG, WebP, SVG, max 5MB)
- **Video for Products/Services** — upload (MP4, WebM, MOV, max 100MB)
- **Photos for Products/Services** — multi-upload (JPEG, PNG, WebP, GIF, max 10MB each, up to 8)

### Section 2: Personal Details

- **Date of Birth** — date picker
- **Marital Status** — Married / Unmarried toggle
  - If Married:
    - **Spouse Name** — text
    - **Spouse Date of Birth** — date picker
    - **Marriage Anniversary** — date picker
- **Children** — Yes / No toggle
  - If Yes: 1 child row by default (Name + DOB), "+ Add Child" button for more, delete button per row
- **Parents** — Yes / No toggle
  - If Yes:
    - **Mother** — Name + DOB
    - **Father** — Name + DOB
- **Residence Address** — same structure as office address + Google Places autocomplete

## User Flow

### Member submitting profile

1. Visits `/profile/{token}`
2. Searches/selects their name from active member roster
3. Redirected to `/profile/{token}/{memberId}`
4. Form loads pre-filled with existing approved profile data (or defaults from Member table)
5. Fills/updates the two sections
6. Clicks Submit → modal: "Verify your email to submit"
7. Shows partially masked email (e.g. `v***l@technodoc.in`), auto-sends OTP
8. If email is wrong/missing, member can enter their email in the modal
9. Enters 6-digit OTP → form submits → success message: "Your profile has been submitted for review"
10. Returning later shows last approved data (not pending submission)

### VP reviewing submissions

1. "Profile Reviews" nav item shows badge with pending count
2. List page: member name, submitted date, status (filterable)
3. Click submission → diff view:
   - Left: current profile (or "No existing profile")
   - Right: submitted changes (changed fields highlighted)
   - File previews inline (images shown, video thumbnail)
4. "Approve" → data written to MemberProfile, files finalized
5. "Reject" + reason → member sees rejection note on revisit

## File Storage

```
/uploads/{chapterId}/{memberId}/
  ├── photo-v1.jpg
  ├── photo-v2.jpg
  ├── logo-v1.png
  ├── video-v1.mp4
  └── products/
      ├── 1-v1.jpg
      └── 2-v1.jpg
```

- Local disk storage (migrate to R2 later)
- Retention: keep last 3 versions per file type per member
- Cleanup runs after approval — deletes files beyond retention limit
- Versioning: increment version number on each new upload

## Email / OTP

- 6-digit numeric code, hashed in DB
- Valid for 10 minutes
- Rate limit: max 3 OTP requests per member per hour
- Email sent via existing email infrastructure (or add Resend/nodemailer)
- Session valid for 1 hour after OTP verification (cookie-based)

## Tech Stack Choices

- **Form**: React Hook Form + Zod validation (existing pattern)
- **File uploads**: Next.js API route with multer or formidable
- **Google Places**: `@react-google-maps/api` or standalone Places Autocomplete
- **OTP email**: Resend or nodemailer (TBD based on existing email setup)
- **Diff computation**: Server-side on submission — compare submitted data vs current MemberProfile
