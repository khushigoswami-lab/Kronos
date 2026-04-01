# Member Profile Page — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build a public-facing member profile form (BNI details + personal details), with OTP verification on submit, VP diff-based approval workflow, local file storage with 3-version retention, and audit trail.

**Architecture:** Public token-based routes for member form (`/profile/{token}`), admin dashboard routes for VP approval (`/profile-reviews`). New Prisma models: `MemberProfile`, `ProfileSubmission`, `ProfileOtp`. File uploads stored locally at `/uploads/{chapterId}/{memberId}/`. Google Places Autocomplete for address fields.

**Tech Stack:** Next.js 16 (App Router), React 19, Prisma 5, React Hook Form + Zod, Tailwind CSS 4, shadcn/ui, TanStack Query, nodemailer (OTP emails), Google Places API.

---

## Task 1: Prisma Schema — New Models

**Files:**
- Modify: `prisma/schema.prisma`

**Step 1: Add the three new models to the schema**

Add after the existing `Member` model (after line 151):

```prisma
enum MaritalStatus {
  MARRIED
  UNMARRIED
}

enum ProfileSubmissionStatus {
  PENDING
  APPROVED
  REJECTED
}

model MemberProfile {
  id                  String         @id @default(uuid())
  memberId            String         @unique
  member              Member         @relation(fields: [memberId], references: [id], onDelete: Cascade)
  displayFirstName    String
  displayLastName     String
  phone               String?
  email               String?
  bniCategory         String?
  presentingCategory  String?
  joinDate            DateTime?
  productsServices    String?
  businessDescription String?
  officeAddress       Json?
  companyLogoUrl      String?
  videoUrl            String?
  productPhotos       String[]       @default([])
  photoUrl            String?
  dateOfBirth         DateTime?
  maritalStatus       MaritalStatus?
  spouse              Json?
  children            Json?
  parents             Json?
  residenceAddress    Json?
  createdAt           DateTime       @default(now())
  updatedAt           DateTime       @updatedAt

  @@index([memberId])
}

model ProfileSubmission {
  id            String                    @id @default(uuid())
  memberId      String
  member        Member                    @relation(fields: [memberId], references: [id], onDelete: Cascade)
  data          Json
  files         Json?
  status        ProfileSubmissionStatus   @default(PENDING)
  diff          Json?
  reviewedBy    String?
  reviewer      User?                     @relation(fields: [reviewedBy], references: [id])
  reviewedAt    DateTime?
  rejectReason  String?
  createdAt     DateTime                  @default(now())

  @@index([memberId])
  @@index([status])
  @@index([createdAt])
}

model ProfileOtp {
  id        String   @id @default(uuid())
  memberId  String
  member    Member   @relation(fields: [memberId], references: [id], onDelete: Cascade)
  codeHash  String
  expiresAt DateTime
  verified  Boolean  @default(false)
  email     String
  createdAt DateTime @default(now())

  @@index([memberId, createdAt])
}
```

**Step 2: Add reverse relations to Member and User models**

In the `Member` model (around line 145), add:

```prisma
  profile            MemberProfile?
  profileSubmissions ProfileSubmission[]
  profileOtps        ProfileOtp[]
```

In the `User` model (around line 93), add:

```prisma
  profileReviews ProfileSubmission[]
```

**Step 3: Run migration**

```bash
npx prisma migrate dev --name add-member-profile-models
```

Expected: Migration creates 3 new tables, no errors.

**Step 4: Verify Prisma client generation**

```bash
npx prisma generate
```

Expected: "Generated Prisma Client" success message.

**Step 5: Commit**

```bash
git add prisma/
git commit -m "feat: add MemberProfile, ProfileSubmission, ProfileOtp models"
```

---

## Task 2: File Upload Infrastructure

**Files:**
- Create: `src/lib/upload.ts`
- Modify: `next.config.ts`
- Modify: `docker-compose.prod.yml`
- Modify: `Dockerfile`

**Step 1: Install dependencies**

```bash
npm install nodemailer
npm install -D @types/nodemailer
```

**Step 2: Create file upload utility**

Create `src/lib/upload.ts`:

```typescript
import { writeFile, mkdir, readdir, unlink } from "fs/promises";
import path from "path";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";
const MAX_VERSIONS = 3;

export type FileCategory = "photo" | "logo" | "video" | "product";

const ALLOWED_TYPES: Record<FileCategory, string[]> = {
  photo: ["image/jpeg", "image/png", "image/webp", "image/svg+xml"],
  logo: ["image/jpeg", "image/png", "image/webp", "image/svg+xml"],
  video: ["video/mp4", "video/webm", "video/quicktime"],
  product: ["image/jpeg", "image/png", "image/webp", "image/gif"],
};

const MAX_SIZES: Record<FileCategory, number> = {
  photo: 5 * 1024 * 1024,       // 5 MB
  logo: 5 * 1024 * 1024,        // 5 MB
  video: 100 * 1024 * 1024,     // 100 MB
  product: 10 * 1024 * 1024,    // 10 MB
};

export function validateFile(file: File, category: FileCategory): string | null {
  if (!ALLOWED_TYPES[category].includes(file.type)) {
    return `Invalid file type. Allowed: ${ALLOWED_TYPES[category].join(", ")}`;
  }
  if (file.size > MAX_SIZES[category]) {
    const maxMB = MAX_SIZES[category] / (1024 * 1024);
    return `File too large. Maximum size: ${maxMB} MB`;
  }
  return null;
}

export async function saveFile(
  file: File,
  chapterId: string,
  memberId: string,
  category: FileCategory,
  index?: number // for product photos
): Promise<string> {
  const dir = category === "product"
    ? path.join(UPLOAD_DIR, chapterId, memberId, "products")
    : path.join(UPLOAD_DIR, chapterId, memberId);

  await mkdir(dir, { recursive: true });

  // Determine version number
  const prefix = category === "product" ? `${index}-` : `${category}-`;
  const existingFiles = await readdir(dir);
  const versions = existingFiles
    .filter((f) => f.startsWith(prefix))
    .map((f) => {
      const match = f.match(new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}v(\\d+)`));
      return match ? parseInt(match[1], 10) : 0;
    })
    .sort((a, b) => b - a);

  const nextVersion = (versions[0] || 0) + 1;
  const ext = file.name.split(".").pop() || "bin";
  const filename = `${prefix}v${nextVersion}.${ext}`;
  const filepath = path.join(dir, filename);

  const buffer = Buffer.from(await file.arrayBuffer());
  await writeFile(filepath, buffer);

  // Clean old versions beyond MAX_VERSIONS
  if (versions.length >= MAX_VERSIONS) {
    const toDelete = versions.slice(MAX_VERSIONS - 1);
    for (const ver of toDelete) {
      const oldFiles = existingFiles.filter((f) =>
        f.match(new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}v${ver}\\.`))
      );
      for (const oldFile of oldFiles) {
        await unlink(path.join(dir, oldFile)).catch(() => {});
      }
    }
  }

  // Return URL path (relative to public serving)
  return `/uploads/${chapterId}/${memberId}${category === "product" ? "/products" : ""}/${filename}`;
}

export async function deleteFile(urlPath: string): Promise<void> {
  const filepath = path.join(UPLOAD_DIR, urlPath.replace("/uploads/", ""));
  await unlink(filepath).catch(() => {});
}
```

**Step 3: Configure Next.js to serve uploads directory**

Modify `next.config.ts` — add to the `nextConfig` object:

```typescript
  // Allow larger file uploads (for videos up to 100MB)
  serverExternalPackages: ["nodemailer"],
```

**Step 4: Create upload API route for serving files**

Create `src/app/api/uploads/[...path]/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import { lookup } from "mime-types";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path: segments } = await params;
  const filePath = path.join(UPLOAD_DIR, ...segments);

  // Prevent path traversal
  const resolved = path.resolve(filePath);
  const uploadRoot = path.resolve(UPLOAD_DIR);
  if (!resolved.startsWith(uploadRoot)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const buffer = await readFile(resolved);
    const mimeType = lookup(resolved) || "application/octet-stream";

    return new NextResponse(buffer, {
      headers: {
        "Content-Type": mimeType,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
}
```

**Step 5: Install mime-types**

```bash
npm install mime-types
npm install -D @types/mime-types
```

**Step 6: Add uploads volume mount to docker-compose.prod.yml**

In the `app` service, add a volumes section:

```yaml
    volumes:
      - uploads_data:/app/uploads
```

And in the top-level `volumes:` section, add:

```yaml
  uploads_data:
    driver: local
```

**Step 7: Add UPLOAD_DIR env var to Dockerfile**

In the Dockerfile, add after existing ENV lines:

```dockerfile
ENV UPLOAD_DIR=/app/uploads
```

And add a mkdir for the uploads directory:

```dockerfile
RUN mkdir -p /app/uploads
```

**Step 8: Commit**

```bash
git add src/lib/upload.ts src/app/api/uploads/ next.config.ts docker-compose.prod.yml Dockerfile package.json package-lock.json
git commit -m "feat: add file upload infrastructure with versioned storage"
```

---

## Task 3: OTP Email Service

**Files:**
- Create: `src/lib/otp.ts`
- Create: `src/lib/email.ts`

**Step 1: Create email service**

Create `src/lib/email.ts`:

```typescript
import nodemailer from "nodemailer";

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "smtp.gmail.com",
  port: parseInt(process.env.SMTP_PORT || "587"),
  secure: process.env.SMTP_SECURE === "true",
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

export async function sendOtpEmail(to: string, code: string, memberName: string): Promise<void> {
  await transporter.sendMail({
    from: process.env.SMTP_FROM || '"BNI Kronos" <noreply@technodoc.in>',
    to,
    subject: "Your Profile Verification Code",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px;">
        <div style="text-align: center; margin-bottom: 24px;">
          <h2 style="color: #cc0000; margin: 0;">BNI Kronos</h2>
          <p style="color: #666; margin: 4px 0 0;">Profile Verification</p>
        </div>
        <p>Hi ${memberName},</p>
        <p>Your verification code for submitting your profile is:</p>
        <div style="text-align: center; margin: 24px 0;">
          <span style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #cc0000; background: #fef2f2; padding: 12px 24px; border-radius: 8px;">
            ${code}
          </span>
        </div>
        <p style="color: #666; font-size: 14px;">This code expires in 10 minutes. If you didn't request this, please ignore this email.</p>
        <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;" />
        <p style="color: #999; font-size: 12px; text-align: center;">Powered by TechnoDoc Solutions</p>
      </div>
    `,
  });
}
```

**Step 2: Create OTP service**

Create `src/lib/otp.ts`:

```typescript
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { sendOtpEmail } from "@/lib/email";

function generateOtp(): string {
  return crypto.randomInt(100000, 999999).toString();
}

function hashOtp(code: string): string {
  return crypto.createHash("sha256").update(code).digest("hex");
}

export async function sendOtp(memberId: string, email: string, memberName: string): Promise<void> {
  // Rate limit: max 3 OTPs per member per hour
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const recentCount = await prisma.profileOtp.count({
    where: {
      memberId,
      createdAt: { gte: oneHourAgo },
    },
  });

  if (recentCount >= 3) {
    throw new Error("Too many OTP requests. Please try again later.");
  }

  const code = generateOtp();
  const codeHash = hashOtp(code);

  await prisma.profileOtp.create({
    data: {
      memberId,
      codeHash,
      email,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000), // 10 minutes
    },
  });

  await sendOtpEmail(email, code, memberName);
}

export async function verifyOtp(memberId: string, code: string): Promise<boolean> {
  const codeHash = hashOtp(code);

  const otp = await prisma.profileOtp.findFirst({
    where: {
      memberId,
      codeHash,
      verified: false,
      expiresAt: { gte: new Date() },
    },
    orderBy: { createdAt: "desc" },
  });

  if (!otp) return false;

  await prisma.profileOtp.update({
    where: { id: otp.id },
    data: { verified: true },
  });

  return true;
}
```

**Step 3: Commit**

```bash
git add src/lib/otp.ts src/lib/email.ts
git commit -m "feat: add OTP generation, verification, and email service"
```

---

## Task 4: Profile Validation Schema

**Files:**
- Create: `src/lib/validations/profile.ts`

**Step 1: Create the Zod validation schema**

Create `src/lib/validations/profile.ts`:

```typescript
import { z } from "zod";

const addressSchema = z.object({
  line1: z.string().optional(),
  line2: z.string().optional(),
  area: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  country: z.string().optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
}).optional();

const spouseSchema = z.object({
  name: z.string().optional(),
  dob: z.string().optional(),
  anniversary: z.string().optional(),
}).optional();

const childSchema = z.object({
  name: z.string().min(1, "Child name is required"),
  dob: z.string().optional(),
});

const parentsSchema = z.object({
  motherName: z.string().optional(),
  motherDob: z.string().optional(),
  fatherName: z.string().optional(),
  fatherDob: z.string().optional(),
}).optional();

export const profileSubmissionSchema = z.object({
  // BNI Details
  displayFirstName: z.string().min(1, "Display first name is required").max(50),
  displayLastName: z.string().min(1, "Display last name is required").max(50),
  companyName: z.string().min(1, "Company name is required").max(100),
  phone: z.string().max(20).optional(),
  email: z.string().email().optional().or(z.literal("")),
  bniCategory: z.string().max(100).optional(),
  presentingCategory: z.string().min(1, "Presenting category is required").max(100),
  joinDate: z.string().optional(),
  productsServices: z.string().max(2000).optional(),
  businessDescription: z.string().max(2000).optional(),
  officeAddress: addressSchema,

  // File URLs (set by server after upload)
  photoUrl: z.string().optional(),
  companyLogoUrl: z.string().optional(),
  videoUrl: z.string().optional(),
  productPhotos: z.array(z.string()).max(8).optional(),

  // Personal Details
  dateOfBirth: z.string().optional(),
  maritalStatus: z.enum(["MARRIED", "UNMARRIED"]).optional(),
  spouse: spouseSchema,
  hasChildren: z.boolean().optional(),
  children: z.array(childSchema).optional(),
  hasParentsDetails: z.boolean().optional(),
  parents: parentsSchema,
  residenceAddress: addressSchema,
});

export type ProfileSubmissionInput = z.infer<typeof profileSubmissionSchema>;
```

**Step 2: Commit**

```bash
git add src/lib/validations/profile.ts
git commit -m "feat: add profile submission Zod validation schema"
```

---

## Task 5: Public API Endpoints

**Files:**
- Create: `src/app/api/public/[token]/members/route.ts`
- Create: `src/app/api/public/[token]/members/[id]/profile/route.ts`
- Create: `src/app/api/public/[token]/upload/route.ts`
- Create: `src/app/api/public/[token]/otp/send/route.ts`
- Create: `src/app/api/public/[token]/otp/verify/route.ts`

**Step 1: Members list endpoint (for name selector)**

Create `src/app/api/public/[token]/members/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Invalid token" }, { status: 404 });
  }

  const members = await prisma.member.findMany({
    where: { chapterId: chapter.id, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true },
    orderBy: { firstName: "asc" },
  });

  return NextResponse.json({ data: members });
}
```

**Step 2: Profile GET/POST endpoint**

Create `src/app/api/public/[token]/members/[id]/profile/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { profileSubmissionSchema } from "@/lib/validations/profile";
import { verifyOtp } from "@/lib/otp";

type RouteParams = { params: Promise<{ token: string; id: string }> };

// GET current profile data (for pre-filling the form)
export async function GET(request: NextRequest, { params }: RouteParams) {
  const { token, id } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Invalid token" }, { status: 404 });
  }

  const member = await prisma.member.findFirst({
    where: { id, chapterId: chapter.id, status: "ACTIVE" },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      company: true,
      category: true,
      email: true,
      joinDate: true,
    },
  });

  if (!member) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  const profile = await prisma.memberProfile.findUnique({
    where: { memberId: id },
  });

  // If no profile exists, return defaults from Member table
  if (!profile) {
    return NextResponse.json({
      data: {
        displayFirstName: member.firstName,
        displayLastName: member.lastName,
        companyName: member.company,
        presentingCategory: member.category,
        email: member.email,
        joinDate: member.joinDate?.toISOString().split("T")[0],
      },
      hasExistingProfile: false,
    });
  }

  return NextResponse.json({
    data: {
      displayFirstName: profile.displayFirstName,
      displayLastName: profile.displayLastName,
      companyName: member.company,
      phone: profile.phone,
      email: profile.email,
      bniCategory: profile.bniCategory,
      presentingCategory: profile.presentingCategory,
      joinDate: profile.joinDate?.toISOString().split("T")[0],
      productsServices: profile.productsServices,
      businessDescription: profile.businessDescription,
      officeAddress: profile.officeAddress,
      photoUrl: profile.photoUrl,
      companyLogoUrl: profile.companyLogoUrl,
      videoUrl: profile.videoUrl,
      productPhotos: profile.productPhotos,
      dateOfBirth: profile.dateOfBirth?.toISOString().split("T")[0],
      maritalStatus: profile.maritalStatus,
      spouse: profile.spouse,
      children: profile.children,
      parents: profile.parents,
      residenceAddress: profile.residenceAddress,
    },
    hasExistingProfile: true,
  });
}

// POST submit profile (requires OTP verification)
export async function POST(request: NextRequest, { params }: RouteParams) {
  const { token, id } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Invalid token" }, { status: 404 });
  }

  const member = await prisma.member.findFirst({
    where: { id, chapterId: chapter.id, status: "ACTIVE" },
  });

  if (!member) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  const body = await request.json();
  const { otpCode, ...profileData } = body;

  // Verify OTP
  if (!otpCode) {
    return NextResponse.json({ error: "OTP code is required" }, { status: 400 });
  }

  const otpValid = await verifyOtp(id, otpCode);
  if (!otpValid) {
    return NextResponse.json({ error: "Invalid or expired OTP" }, { status: 401 });
  }

  // Validate profile data
  const parsed = profileSubmissionSchema.safeParse(profileData);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation error", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  // Compute diff against current profile
  const currentProfile = await prisma.memberProfile.findUnique({
    where: { memberId: id },
  });

  let diff: Record<string, { old: unknown; new: unknown }> | null = null;
  if (currentProfile) {
    diff = {};
    const currentData: Record<string, unknown> = {
      displayFirstName: currentProfile.displayFirstName,
      displayLastName: currentProfile.displayLastName,
      phone: currentProfile.phone,
      email: currentProfile.email,
      bniCategory: currentProfile.bniCategory,
      presentingCategory: currentProfile.presentingCategory,
      joinDate: currentProfile.joinDate?.toISOString().split("T")[0],
      productsServices: currentProfile.productsServices,
      businessDescription: currentProfile.businessDescription,
      officeAddress: currentProfile.officeAddress,
      photoUrl: currentProfile.photoUrl,
      companyLogoUrl: currentProfile.companyLogoUrl,
      videoUrl: currentProfile.videoUrl,
      productPhotos: currentProfile.productPhotos,
      dateOfBirth: currentProfile.dateOfBirth?.toISOString().split("T")[0],
      maritalStatus: currentProfile.maritalStatus,
      spouse: currentProfile.spouse,
      children: currentProfile.children,
      parents: currentProfile.parents,
      residenceAddress: currentProfile.residenceAddress,
    };

    for (const [key, newVal] of Object.entries(parsed.data)) {
      const oldVal = currentData[key];
      if (JSON.stringify(oldVal) !== JSON.stringify(newVal)) {
        diff[key] = { old: oldVal ?? null, new: newVal ?? null };
      }
    }

    if (Object.keys(diff).length === 0) diff = null;
  }

  // Create submission
  const submission = await prisma.profileSubmission.create({
    data: {
      memberId: id,
      data: parsed.data as any,
      status: "PENDING",
      diff: diff as any,
    },
  });

  return NextResponse.json({
    data: submission,
    message: "Profile submitted for review",
  });
}
```

**Step 3: File upload endpoint**

Create `src/app/api/public/[token]/upload/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { saveFile, validateFile, FileCategory } from "@/lib/upload";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Invalid token" }, { status: 404 });
  }

  const formData = await request.formData();
  const file = formData.get("file") as File | null;
  const memberId = formData.get("memberId") as string | null;
  const category = formData.get("category") as FileCategory | null;
  const index = formData.get("index") as string | null;

  if (!file || !memberId || !category) {
    return NextResponse.json(
      { error: "file, memberId, and category are required" },
      { status: 400 }
    );
  }

  // Verify member belongs to this chapter
  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id, status: "ACTIVE" },
  });

  if (!member) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  // Validate file
  const validationError = validateFile(file, category);
  if (validationError) {
    return NextResponse.json({ error: validationError }, { status: 400 });
  }

  const url = await saveFile(
    file,
    chapter.id,
    memberId,
    category,
    index ? parseInt(index, 10) : undefined
  );

  return NextResponse.json({ url });
}
```

**Step 4: OTP send endpoint**

Create `src/app/api/public/[token]/otp/send/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { sendOtp } from "@/lib/otp";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Invalid token" }, { status: 404 });
  }

  const { memberId, email } = await request.json();

  if (!memberId) {
    return NextResponse.json({ error: "memberId is required" }, { status: 400 });
  }

  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id, status: "ACTIVE" },
  });

  if (!member) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  // Use provided email or member's email
  const targetEmail = email || member.email;
  if (!targetEmail) {
    return NextResponse.json(
      { error: "No email address found. Please provide your email." },
      { status: 400 }
    );
  }

  try {
    await sendOtp(memberId, targetEmail, `${member.firstName} ${member.lastName}`);
  } catch (error) {
    if (error instanceof Error && error.message.includes("Too many")) {
      return NextResponse.json({ error: error.message }, { status: 429 });
    }
    console.error("Failed to send OTP:", error);
    return NextResponse.json({ error: "Failed to send OTP" }, { status: 500 });
  }

  // Return masked email for display
  const masked = targetEmail.replace(/(.{1,2})(.*)(@.*)/, (_, start, middle, domain) =>
    start + "*".repeat(Math.min(middle.length, 5)) + domain
  );

  return NextResponse.json({ maskedEmail: masked });
}
```

**Step 5: OTP verify endpoint**

Create `src/app/api/public/[token]/otp/verify/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { verifyOtp } from "@/lib/otp";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Invalid token" }, { status: 404 });
  }

  const { memberId, code } = await request.json();

  if (!memberId || !code) {
    return NextResponse.json(
      { error: "memberId and code are required" },
      { status: 400 }
    );
  }

  const valid = await verifyOtp(memberId, code);

  if (!valid) {
    return NextResponse.json(
      { error: "Invalid or expired OTP" },
      { status: 401 }
    );
  }

  return NextResponse.json({ verified: true });
}
```

**Step 6: Commit**

```bash
git add src/app/api/public/
git commit -m "feat: add public profile API endpoints (members, profile, upload, OTP)"
```

---

## Task 6: Public Profile Form — Member Selector Page

**Files:**
- Create: `src/app/profile/[token]/page.tsx`
- Create: `src/app/profile/[token]/layout.tsx`

**Step 1: Create the layout**

Create `src/app/profile/[token]/layout.tsx`:

```typescript
export const metadata = { robots: "noindex, nofollow" };

export default function ProfileLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      {children}
    </div>
  );
}
```

**Step 2: Create the member selector page**

Create `src/app/profile/[token]/page.tsx`:

```typescript
import { notFound } from "next/navigation";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { MemberSelector } from "./MemberSelector";

export default async function ProfileSelectorPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) notFound();

  const members = await prisma.member.findMany({
    where: { chapterId: chapter.id, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true },
    orderBy: { firstName: "asc" },
  });

  return (
    <MemberSelector
      chapterName={chapter.name}
      members={members}
      token={token}
    />
  );
}
```

**Step 3: Create the MemberSelector client component**

Create `src/app/profile/[token]/MemberSelector.tsx`:

```typescript
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search, User, ChevronRight } from "lucide-react";

interface Member {
  id: string;
  firstName: string;
  lastName: string;
}

export function MemberSelector({
  chapterName,
  members,
  token,
}: {
  chapterName: string;
  members: Member[];
  token: string;
}) {
  const [search, setSearch] = useState("");
  const router = useRouter();

  const filtered = search
    ? members.filter((m) =>
        `${m.firstName} ${m.lastName}`.toLowerCase().includes(search.toLowerCase())
      )
    : members;

  return (
    <div className="max-w-lg mx-auto px-4 py-8">
      {/* Header */}
      <div className="text-center mb-8">
        <div className="w-16 h-16 bg-bni-red rounded-full flex items-center justify-center mx-auto mb-4">
          <span className="text-white font-bold text-xl">BNI</span>
        </div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
          {chapterName}
        </h1>
        <p className="text-gray-500 dark:text-gray-400 mt-1">
          Select your name to update your profile
        </p>
      </div>

      {/* Search */}
      <div className="relative mb-4">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
        <input
          type="text"
          placeholder="Search your name..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-bni-red/50 focus:border-bni-red/50 transition-all"
        />
      </div>

      {/* Member List */}
      <div className="space-y-2">
        {filtered.map((member) => (
          <button
            key={member.id}
            onClick={() => router.push(`/profile/${token}/${member.id}`)}
            className="w-full flex items-center gap-3 p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:border-bni-red/50 hover:bg-red-50 dark:hover:bg-gray-800 transition-all text-left group"
          >
            <div className="w-10 h-10 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center shrink-0">
              <User className="w-5 h-5 text-gray-400" />
            </div>
            <span className="flex-1 font-medium text-gray-900 dark:text-white">
              {member.firstName} {member.lastName}
            </span>
            <ChevronRight className="w-4 h-4 text-gray-400 group-hover:text-bni-red transition-colors" />
          </button>
        ))}

        {filtered.length === 0 && (
          <div className="py-12 text-center">
            <p className="text-gray-400 text-sm">No members found</p>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="mt-12 flex flex-col items-center gap-2">
        <p className="text-[10px] uppercase tracking-widest text-gray-400">Powered by</p>
        <a href="https://technodoc.in" target="_blank" rel="noopener noreferrer">
          <img
            src="/images/TechnoDoc-Logo.png"
            alt="TechnoDoc Solutions"
            className="h-12 opacity-60 hover:opacity-100 transition-opacity"
          />
        </a>
      </div>
    </div>
  );
}
```

**Step 4: Commit**

```bash
git add src/app/profile/
git commit -m "feat: add public profile member selector page"
```

---

## Task 7: Public Profile Form — Main Form Page

**Files:**
- Create: `src/app/profile/[token]/[memberId]/page.tsx`
- Create: `src/app/profile/[token]/[memberId]/ProfileForm.tsx`
- Create: `src/app/profile/[token]/[memberId]/OtpModal.tsx`
- Create: `src/app/profile/[token]/[memberId]/AddressField.tsx`
- Create: `src/app/profile/[token]/[memberId]/FileUpload.tsx`

This is the largest task. Build the complete two-section profile form matching the design spec.

**Step 1: Create the server page**

Create `src/app/profile/[token]/[memberId]/page.tsx`:

```typescript
import { notFound } from "next/navigation";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { ProfileForm } from "./ProfileForm";

export default async function ProfileFormPage({
  params,
}: {
  params: Promise<{ token: string; memberId: string }>;
}) {
  const { token, memberId } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) notFound();

  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id, status: "ACTIVE" },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      company: true,
      category: true,
      email: true,
      joinDate: true,
    },
  });

  if (!member) notFound();

  const profile = await prisma.memberProfile.findUnique({
    where: { memberId },
  });

  // Build initial form data
  const initialData = profile
    ? {
        displayFirstName: profile.displayFirstName,
        displayLastName: profile.displayLastName,
        companyName: member.company,
        phone: profile.phone || "",
        email: profile.email || "",
        bniCategory: profile.bniCategory || "",
        presentingCategory: profile.presentingCategory || "",
        joinDate: profile.joinDate?.toISOString().split("T")[0] || "",
        productsServices: profile.productsServices || "",
        businessDescription: profile.businessDescription || "",
        officeAddress: (profile.officeAddress as any) || {},
        photoUrl: profile.photoUrl || "",
        companyLogoUrl: profile.companyLogoUrl || "",
        videoUrl: profile.videoUrl || "",
        productPhotos: profile.productPhotos || [],
        dateOfBirth: profile.dateOfBirth?.toISOString().split("T")[0] || "",
        maritalStatus: profile.maritalStatus || "",
        spouse: (profile.spouse as any) || {},
        hasChildren: Array.isArray(profile.children) && (profile.children as any[]).length > 0,
        children: (profile.children as any) || [],
        hasParentsDetails: !!(profile.parents as any)?.motherName || !!(profile.parents as any)?.fatherName,
        parents: (profile.parents as any) || {},
        residenceAddress: (profile.residenceAddress as any) || {},
      }
    : {
        displayFirstName: member.firstName,
        displayLastName: member.lastName,
        companyName: member.company,
        phone: "",
        email: member.email || "",
        bniCategory: "",
        presentingCategory: member.category,
        joinDate: member.joinDate?.toISOString().split("T")[0] || "",
        productsServices: "",
        businessDescription: "",
        officeAddress: {},
        photoUrl: "",
        companyLogoUrl: "",
        videoUrl: "",
        productPhotos: [],
        dateOfBirth: "",
        maritalStatus: "",
        spouse: {},
        hasChildren: false,
        children: [],
        hasParentsDetails: false,
        parents: {},
        residenceAddress: {},
      };

  return (
    <ProfileForm
      token={token}
      memberId={memberId}
      memberName={`${member.firstName} ${member.lastName}`}
      memberEmail={member.email}
      initialData={initialData}
      hasExistingProfile={!!profile}
    />
  );
}
```

**Step 2: Create FileUpload component**

Create `src/app/profile/[token]/[memberId]/FileUpload.tsx`:

```typescript
"use client";

import { useState, useRef } from "react";
import { Upload, X, Loader2 } from "lucide-react";

interface FileUploadProps {
  token: string;
  memberId: string;
  category: "photo" | "logo" | "video" | "product";
  accept: string;
  maxSizeMB: number;
  label: string;
  hint: string;
  value?: string;
  onChange: (url: string) => void;
  onRemove?: () => void;
  index?: number;
}

export function FileUpload({
  token,
  memberId,
  category,
  accept,
  maxSizeMB,
  label,
  hint,
  value,
  onChange,
  onRemove,
  index,
}: FileUploadProps) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleUpload = async (file: File) => {
    setError(null);
    setUploading(true);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("memberId", memberId);
      formData.append("category", category);
      if (index !== undefined) formData.append("index", index.toString());

      const res = await fetch(`/api/public/${token}/upload`, {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Upload failed");
      }

      const { url } = await res.json();
      onChange(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const isImage = category !== "video";
  const isVideo = category === "video";

  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
        {label}
      </label>

      {value ? (
        <div className="relative inline-block">
          {isImage && (
            <img
              src={`/api/uploads/${value.replace("/uploads/", "")}`}
              alt={label}
              className="w-32 h-32 object-cover rounded-lg border border-gray-200 dark:border-gray-700"
            />
          )}
          {isVideo && (
            <video
              src={`/api/uploads/${value.replace("/uploads/", "")}`}
              className="w-48 h-32 object-cover rounded-lg border border-gray-200 dark:border-gray-700"
              controls
            />
          )}
          {onRemove && (
            <button
              type="button"
              onClick={onRemove}
              className="absolute -top-2 -right-2 w-6 h-6 bg-red-500 text-white rounded-full flex items-center justify-center hover:bg-red-600 transition-colors"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="flex flex-col items-center justify-center w-full py-6 border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-xl hover:border-bni-red/50 transition-colors cursor-pointer disabled:opacity-50"
        >
          {uploading ? (
            <Loader2 className="w-8 h-8 text-gray-400 animate-spin" />
          ) : (
            <Upload className="w-8 h-8 text-gray-400" />
          )}
          <span className="text-sm text-gray-500 mt-2">
            {uploading ? "Uploading..." : `Upload ${label}`}
          </span>
          <span className="text-xs text-gray-400 mt-1">{hint}</span>
        </button>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleUpload(file);
          e.target.value = "";
        }}
      />

      {error && <p className="text-sm text-red-500 mt-1">{error}</p>}
    </div>
  );
}
```

**Step 3: Create AddressField component**

Create `src/app/profile/[token]/[memberId]/AddressField.tsx`:

```typescript
"use client";

import { useRef, useEffect, useState } from "react";
import { MapPin } from "lucide-react";

interface Address {
  line1?: string;
  line2?: string;
  area?: string;
  city?: string;
  state?: string;
  country?: string;
  lat?: number;
  lng?: number;
}

interface AddressFieldProps {
  label: string;
  value: Address;
  onChange: (address: Address) => void;
}

export function AddressField({ label, value, onChange }: AddressFieldProps) {
  const autocompleteRef = useRef<HTMLInputElement>(null);
  const [googleLoaded, setGoogleLoaded] = useState(false);

  useEffect(() => {
    // Check if Google Maps is loaded
    if (typeof window !== "undefined" && window.google?.maps?.places) {
      setGoogleLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!googleLoaded || !autocompleteRef.current) return;

    const autocomplete = new window.google.maps.places.Autocomplete(
      autocompleteRef.current,
      { types: ["geocode"] }
    );

    autocomplete.addListener("place_changed", () => {
      const place = autocomplete.getPlace();
      if (!place.address_components) return;

      const get = (type: string) =>
        place.address_components?.find((c: any) => c.types.includes(type))?.long_name || "";

      onChange({
        ...value,
        line1: `${get("street_number")} ${get("route")}`.trim(),
        area: get("sublocality_level_1") || get("sublocality"),
        city: get("locality"),
        state: get("administrative_area_level_1"),
        country: get("country"),
        lat: place.geometry?.location?.lat(),
        lng: place.geometry?.location?.lng(),
      });
    });
  }, [googleLoaded]);

  const update = (field: keyof Address, val: string) => {
    onChange({ ...value, [field]: val });
  };

  return (
    <fieldset className="border border-gray-200 dark:border-gray-700 rounded-xl p-4 space-y-3">
      <legend className="text-sm font-semibold text-gray-700 dark:text-gray-300 px-2">
        {label}
      </legend>

      {/* Google Places Search */}
      {googleLoaded && (
        <div className="relative">
          <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <input
            ref={autocompleteRef}
            type="text"
            placeholder="Search location..."
            className="w-full pl-10 pr-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-bni-red/50"
          />
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2">
          <input
            type="text"
            placeholder="Address Line 1"
            value={value.line1 || ""}
            onChange={(e) => update("line1", e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-bni-red/50"
          />
          <p className="text-xs text-gray-400 mt-0.5">Building, Street</p>
        </div>
        <div className="sm:col-span-2">
          <input
            type="text"
            placeholder="Address Line 2"
            value={value.line2 || ""}
            onChange={(e) => update("line2", e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-bni-red/50"
          />
          <p className="text-xs text-gray-400 mt-0.5">Landmark, Floor</p>
        </div>
        <div>
          <input
            type="text"
            placeholder="Area / Locality"
            value={value.area || ""}
            onChange={(e) => update("area", e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-bni-red/50"
          />
        </div>
        <div>
          <input
            type="text"
            placeholder="City"
            value={value.city || ""}
            onChange={(e) => update("city", e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-bni-red/50"
          />
        </div>
        <div>
          <input
            type="text"
            placeholder="State"
            value={value.state || ""}
            onChange={(e) => update("state", e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-bni-red/50"
          />
        </div>
        <div>
          <input
            type="text"
            placeholder="Country"
            value={value.country || ""}
            onChange={(e) => update("country", e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-bni-red/50"
          />
        </div>
      </div>
    </fieldset>
  );
}
```

**Step 4: Create OTP Modal component**

Create `src/app/profile/[token]/[memberId]/OtpModal.tsx`:

```typescript
"use client";

import { useState } from "react";
import { Loader2, Mail, X } from "lucide-react";

interface OtpModalProps {
  open: boolean;
  onClose: () => void;
  onVerified: (code: string) => void;
  token: string;
  memberId: string;
  memberEmail: string;
}

export function OtpModal({
  open,
  onClose,
  onVerified,
  token,
  memberId,
  memberEmail,
}: OtpModalProps) {
  const [step, setStep] = useState<"send" | "verify">("send");
  const [email, setEmail] = useState(memberEmail);
  const [maskedEmail, setMaskedEmail] = useState("");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSendOtp = async () => {
    setError(null);
    setLoading(true);

    try {
      const res = await fetch(`/api/public/${token}/otp/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId, email: email || undefined }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setMaskedEmail(data.maskedEmail);
      setStep("verify");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send OTP");
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async () => {
    if (code.length !== 6) {
      setError("Please enter the 6-digit code");
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const res = await fetch(`/api/public/${token}/otp/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId, code }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      onVerified(code);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl max-w-md w-full p-6 relative">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-gray-400 hover:text-gray-600"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="text-center mb-6">
          <div className="w-14 h-14 bg-bni-red/10 rounded-full flex items-center justify-center mx-auto mb-3">
            <Mail className="w-7 h-7 text-bni-red" />
          </div>
          <h2 className="text-xl font-bold text-gray-900 dark:text-white">
            Verify Your Email
          </h2>
          <p className="text-sm text-gray-500 mt-1">
            {step === "send"
              ? "We'll send a verification code to your email"
              : `Enter the 6-digit code sent to ${maskedEmail}`}
          </p>
        </div>

        {step === "send" && (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Email Address
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="your@email.com"
                className="w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-bni-red/50"
              />
            </div>

            <button
              onClick={handleSendOtp}
              disabled={loading || !email}
              className="w-full py-3 bg-bni-red text-white rounded-xl font-medium hover:bg-red-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              Send Verification Code
            </button>
          </div>
        )}

        {step === "verify" && (
          <div className="space-y-4">
            <div>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="000000"
                maxLength={6}
                className="w-full px-4 py-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-center text-2xl font-bold tracking-[0.5em] text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-bni-red/50"
              />
            </div>

            <button
              onClick={handleVerify}
              disabled={loading || code.length !== 6}
              className="w-full py-3 bg-bni-red text-white rounded-xl font-medium hover:bg-red-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              Verify & Submit
            </button>

            <button
              onClick={() => { setStep("send"); setCode(""); setError(null); }}
              className="w-full text-sm text-gray-500 hover:text-gray-700 transition-colors"
            >
              Didn't receive it? Send again
            </button>
          </div>
        )}

        {error && (
          <p className="text-sm text-red-500 text-center mt-3">{error}</p>
        )}
      </div>
    </div>
  );
}
```

**Step 5: Create the main ProfileForm component**

Create `src/app/profile/[token]/[memberId]/ProfileForm.tsx`. This is the largest component — the two-section form.

```typescript
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus, Trash2, CheckCircle, Loader2 } from "lucide-react";
import { FileUpload } from "./FileUpload";
import { AddressField } from "./AddressField";
import { OtpModal } from "./OtpModal";
import Link from "next/link";

interface ProfileFormProps {
  token: string;
  memberId: string;
  memberName: string;
  memberEmail: string;
  initialData: any;
  hasExistingProfile: boolean;
}

export function ProfileForm({
  token,
  memberId,
  memberName,
  memberEmail,
  initialData,
  hasExistingProfile,
}: ProfileFormProps) {
  const router = useRouter();
  const [form, setForm] = useState(initialData);
  const [showOtp, setShowOtp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (field: string, value: any) => {
    setForm((prev: any) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    // Basic validation
    if (!form.displayFirstName?.trim() || !form.displayLastName?.trim() || !form.companyName?.trim() || !form.presentingCategory?.trim()) {
      setError("Please fill in all required fields (marked with *)");
      return;
    }

    setError(null);
    setShowOtp(true);
  };

  const handleOtpVerified = async (otpCode: string) => {
    setShowOtp(false);
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch(`/api/public/${token}/members/${memberId}/profile`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, otpCode }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed");
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center">
        <div className="w-20 h-20 bg-emerald-100 dark:bg-emerald-900/30 rounded-full flex items-center justify-center mx-auto mb-6">
          <CheckCircle className="w-10 h-10 text-emerald-600" />
        </div>
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
          Profile Submitted!
        </h2>
        <p className="text-gray-500 dark:text-gray-400 mb-8">
          Your profile has been submitted for review. You'll be notified once it's approved.
        </p>
        <Link
          href={`/profile/${token}`}
          className="inline-flex items-center gap-2 px-6 py-3 bg-bni-red text-white rounded-xl font-medium hover:bg-red-700 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Members
        </Link>
      </div>
    );
  }

  const inputClass = "w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-bni-red/50 focus:border-bni-red/50 transition-all";
  const labelClass = "block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1";

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 pb-20">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <Link
          href={`/profile/${token}`}
          className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
        >
          <ArrowLeft className="w-5 h-5 text-gray-500" />
        </Link>
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-white">Member Profile</h1>
          <p className="text-sm text-gray-500">{memberName}</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-8">
        {/* ===== SECTION 1: BNI DETAILS ===== */}
        <section>
          <div className="flex items-center gap-2 mb-4 pb-2 border-b border-gray-200 dark:border-gray-700">
            <div className="w-8 h-8 bg-bni-red rounded-full flex items-center justify-center">
              <span className="text-white font-bold text-xs">BNI</span>
            </div>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">BNI Details</h2>
          </div>

          <div className="space-y-4">
            {/* Member Photo */}
            <FileUpload
              token={token}
              memberId={memberId}
              category="photo"
              accept="image/jpeg,image/png,image/webp,image/svg+xml"
              maxSizeMB={5}
              label="Member's Photo"
              hint="JPEG, PNG, WebP, SVG - Max 5 MB"
              value={form.photoUrl}
              onChange={(url) => update("photoUrl", url)}
              onRemove={() => update("photoUrl", "")}
            />

            {/* Name fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Display First Name *</label>
                <input
                  type="text"
                  value={form.displayFirstName}
                  onChange={(e) => update("displayFirstName", e.target.value)}
                  className={inputClass}
                  required
                />
              </div>
              <div>
                <label className={labelClass}>Display Last Name *</label>
                <input
                  type="text"
                  value={form.displayLastName}
                  onChange={(e) => update("displayLastName", e.target.value)}
                  className={inputClass}
                  required
                />
              </div>
            </div>

            {/* Company */}
            <div>
              <label className={labelClass}>Company Name *</label>
              <input
                type="text"
                value={form.companyName}
                onChange={(e) => update("companyName", e.target.value)}
                className={inputClass}
                required
              />
            </div>

            {/* Phone & Email */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Phone Number</label>
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => update("phone", e.target.value)}
                  placeholder="+91 98765 43210"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Email Id</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => update("email", e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            {/* Categories */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>BNI Category</label>
                <input
                  type="text"
                  value={form.bniCategory}
                  onChange={(e) => update("bniCategory", e.target.value)}
                  placeholder="e.g. IT Services, Healthcare"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Presenting Category *</label>
                <input
                  type="text"
                  value={form.presentingCategory}
                  onChange={(e) => update("presentingCategory", e.target.value)}
                  placeholder="e.g. Web Development, Ayurveda"
                  className={inputClass}
                  required
                />
              </div>
            </div>

            {/* Join Date */}
            <div className="max-w-xs">
              <label className={labelClass}>Join Date</label>
              <input
                type="date"
                value={form.joinDate}
                onChange={(e) => update("joinDate", e.target.value)}
                className={inputClass}
              />
            </div>

            {/* Products/Services */}
            <div>
              <label className={labelClass}>List of Products / Services</label>
              <textarea
                value={form.productsServices}
                onChange={(e) => update("productsServices", e.target.value)}
                placeholder="List your products and services..."
                rows={3}
                className={inputClass}
              />
            </div>

            {/* Business Description */}
            <div>
              <label className={labelClass}>Business Description (Short Bio)</label>
              <textarea
                value={form.businessDescription}
                onChange={(e) => update("businessDescription", e.target.value)}
                placeholder="Tell us about your business..."
                rows={3}
                className={inputClass}
              />
            </div>

            {/* Office Address */}
            <AddressField
              label="Office Address"
              value={form.officeAddress}
              onChange={(addr) => update("officeAddress", addr)}
            />

            {/* Company Logo */}
            <FileUpload
              token={token}
              memberId={memberId}
              category="logo"
              accept="image/jpeg,image/png,image/webp,image/svg+xml"
              maxSizeMB={5}
              label="Company Logo"
              hint="JPEG, PNG, WebP, SVG - Max 5 MB"
              value={form.companyLogoUrl}
              onChange={(url) => update("companyLogoUrl", url)}
              onRemove={() => update("companyLogoUrl", "")}
            />

            {/* Video */}
            <FileUpload
              token={token}
              memberId={memberId}
              category="video"
              accept="video/mp4,video/webm,video/quicktime"
              maxSizeMB={100}
              label="Video for Products/Services"
              hint="MP4, WebM, MOV - Max 100 MB"
              value={form.videoUrl}
              onChange={(url) => update("videoUrl", url)}
              onRemove={() => update("videoUrl", "")}
            />

            {/* Product Photos */}
            <div>
              <label className={labelClass}>Photos for Products/Services</label>
              <p className="text-xs text-gray-400 mb-2">JPEG, PNG, WebP, GIF - Max 10 MB each - Up to 8 images</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(form.productPhotos || []).map((url: string, i: number) => (
                  <FileUpload
                    key={i}
                    token={token}
                    memberId={memberId}
                    category="product"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    maxSizeMB={10}
                    label=""
                    hint=""
                    value={url}
                    index={i}
                    onChange={(newUrl) => {
                      const photos = [...(form.productPhotos || [])];
                      photos[i] = newUrl;
                      update("productPhotos", photos);
                    }}
                    onRemove={() => {
                      const photos = (form.productPhotos || []).filter((_: any, j: number) => j !== i);
                      update("productPhotos", photos);
                    }}
                  />
                ))}
                {(form.productPhotos || []).length < 8 && (
                  <FileUpload
                    token={token}
                    memberId={memberId}
                    category="product"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    maxSizeMB={10}
                    label="Add Image"
                    hint=""
                    index={(form.productPhotos || []).length}
                    onChange={(url) => {
                      const photos = [...(form.productPhotos || []), url];
                      update("productPhotos", photos);
                    }}
                  />
                )}
              </div>
            </div>
          </div>
        </section>

        {/* ===== SECTION 2: PERSONAL DETAILS ===== */}
        <section>
          <div className="flex items-center gap-2 mb-4 pb-2 border-b border-gray-200 dark:border-gray-700">
            <div className="w-8 h-8 bg-gray-800 dark:bg-gray-200 rounded-full flex items-center justify-center">
              <span className="text-white dark:text-gray-800 font-bold text-xs">P</span>
            </div>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Personal Details</h2>
          </div>

          <div className="space-y-4">
            {/* Date of Birth */}
            <div className="max-w-xs">
              <label className={labelClass}>Member's Date of Birth</label>
              <input
                type="date"
                value={form.dateOfBirth}
                onChange={(e) => update("dateOfBirth", e.target.value)}
                className={inputClass}
              />
            </div>

            {/* Marital Status */}
            <div>
              <label className={labelClass}>What is your marital status?</label>
              <div className="flex gap-2 mt-1">
                {["MARRIED", "UNMARRIED"].map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => update("maritalStatus", status)}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                      form.maritalStatus === status
                        ? "bg-bni-red text-white"
                        : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"
                    }`}
                  >
                    {status === "MARRIED" ? "Married" : "Unmarried"}
                  </button>
                ))}
              </div>
            </div>

            {/* Spouse Details (conditional) */}
            {form.maritalStatus === "MARRIED" && (
              <fieldset className="border border-gray-200 dark:border-gray-700 rounded-xl p-4 space-y-3">
                <legend className="text-sm font-semibold text-bni-red px-2">SPOUSE</legend>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={labelClass}>Spouse Name</label>
                    <input
                      type="text"
                      value={form.spouse?.name || ""}
                      onChange={(e) => update("spouse", { ...form.spouse, name: e.target.value })}
                      placeholder="Name"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Date of Birth</label>
                    <input
                      type="date"
                      value={form.spouse?.dob || ""}
                      onChange={(e) => update("spouse", { ...form.spouse, dob: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Marriage Anniversary</label>
                    <input
                      type="date"
                      value={form.spouse?.anniversary || ""}
                      onChange={(e) => update("spouse", { ...form.spouse, anniversary: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                </div>
              </fieldset>
            )}

            {/* Children */}
            <div>
              <label className={labelClass}>Would you like to add children details?</label>
              <div className="flex gap-2 mt-1">
                {[true, false].map((val) => (
                  <button
                    key={String(val)}
                    type="button"
                    onClick={() => {
                      update("hasChildren", val);
                      if (val && (!form.children || form.children.length === 0)) {
                        update("children", [{ name: "", dob: "" }]);
                      }
                    }}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                      form.hasChildren === val
                        ? "bg-bni-red text-white"
                        : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"
                    }`}
                  >
                    {val ? "Yes" : "No"}
                  </button>
                ))}
              </div>
            </div>

            {form.hasChildren && (
              <fieldset className="border border-gray-200 dark:border-gray-700 rounded-xl p-4 space-y-3">
                <legend className="text-sm font-semibold text-bni-red px-2">CHILDREN</legend>
                {(form.children || []).map((child: any, i: number) => (
                  <div key={i} className="flex items-end gap-3">
                    <div className="flex-1">
                      <label className={labelClass}>Child {i + 1} Name</label>
                      <input
                        type="text"
                        value={child.name}
                        onChange={(e) => {
                          const children = [...form.children];
                          children[i] = { ...children[i], name: e.target.value };
                          update("children", children);
                        }}
                        placeholder="Name"
                        className={inputClass}
                      />
                    </div>
                    <div className="flex-1">
                      <label className={labelClass}>Date of Birth</label>
                      <input
                        type="date"
                        value={child.dob}
                        onChange={(e) => {
                          const children = [...form.children];
                          children[i] = { ...children[i], dob: e.target.value };
                          update("children", children);
                        }}
                        className={inputClass}
                      />
                    </div>
                    {form.children.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const children = form.children.filter((_: any, j: number) => j !== i);
                          update("children", children);
                        }}
                        className="p-2 text-red-400 hover:text-red-600 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => update("children", [...(form.children || []), { name: "", dob: "" }])}
                  className="flex items-center gap-1 text-sm text-bni-red hover:text-red-700 font-medium transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  Add Child
                </button>
              </fieldset>
            )}

            {/* Parents */}
            <div>
              <label className={labelClass}>Would you like to add parents' details?</label>
              <div className="flex gap-2 mt-1">
                {[true, false].map((val) => (
                  <button
                    key={String(val)}
                    type="button"
                    onClick={() => update("hasParentsDetails", val)}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                      form.hasParentsDetails === val
                        ? "bg-bni-red text-white"
                        : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"
                    }`}
                  >
                    {val ? "Yes" : "No"}
                  </button>
                ))}
              </div>
            </div>

            {form.hasParentsDetails && (
              <fieldset className="border border-gray-200 dark:border-gray-700 rounded-xl p-4 space-y-4">
                <legend className="text-sm font-semibold text-bni-red px-2">PARENTS</legend>

                {/* Mother */}
                <div>
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Mother</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={labelClass}>Mother's Name</label>
                      <input
                        type="text"
                        value={form.parents?.motherName || ""}
                        onChange={(e) => update("parents", { ...form.parents, motherName: e.target.value })}
                        placeholder="Name"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Date of Birth</label>
                      <input
                        type="date"
                        value={form.parents?.motherDob || ""}
                        onChange={(e) => update("parents", { ...form.parents, motherDob: e.target.value })}
                        className={inputClass}
                      />
                    </div>
                  </div>
                </div>

                {/* Father */}
                <div>
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Father</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={labelClass}>Father's Name</label>
                      <input
                        type="text"
                        value={form.parents?.fatherName || ""}
                        onChange={(e) => update("parents", { ...form.parents, fatherName: e.target.value })}
                        placeholder="Name"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Date of Birth</label>
                      <input
                        type="date"
                        value={form.parents?.fatherDob || ""}
                        onChange={(e) => update("parents", { ...form.parents, fatherDob: e.target.value })}
                        className={inputClass}
                      />
                    </div>
                  </div>
                </div>
              </fieldset>
            )}

            {/* Residence Address */}
            <AddressField
              label="Residence Address"
              value={form.residenceAddress}
              onChange={(addr) => update("residenceAddress", addr)}
            />
          </div>
        </section>

        {/* Error */}
        {error && (
          <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl">
            <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
          </div>
        )}

        {/* Submit Button */}
        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3.5 bg-bni-red text-white rounded-xl font-semibold text-lg hover:bg-red-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2 shadow-lg shadow-red-500/20"
        >
          {submitting && <Loader2 className="w-5 h-5 animate-spin" />}
          {submitting ? "Submitting..." : "Submit"}
        </button>
      </form>

      {/* Footer */}
      <div className="mt-12 flex flex-col items-center gap-2">
        <p className="text-[10px] uppercase tracking-widest text-gray-400">Powered by</p>
        <a href="https://technodoc.in" target="_blank" rel="noopener noreferrer">
          <img
            src="/images/TechnoDoc-Logo.png"
            alt="TechnoDoc Solutions"
            className="h-12 opacity-60 hover:opacity-100 transition-opacity"
          />
        </a>
      </div>

      {/* OTP Modal */}
      <OtpModal
        open={showOtp}
        onClose={() => setShowOtp(false)}
        onVerified={handleOtpVerified}
        token={token}
        memberId={memberId}
        memberEmail={form.email || memberEmail}
      />
    </div>
  );
}
```

**Step 6: Commit**

```bash
git add src/app/profile/
git commit -m "feat: add public profile form with file uploads, OTP verification"
```

---

## Task 8: VP Approval Dashboard — API Endpoints

**Files:**
- Create: `src/app/api/chapters/[chapterId]/profile-submissions/route.ts`
- Create: `src/app/api/chapters/[chapterId]/profile-submissions/[id]/route.ts`

**Step 1: List submissions endpoint**

Create `src/app/api/chapters/[chapterId]/profile-submissions/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ chapterId: string }> }
) {
  const session = await auth();
  const { chapterId } = await params;

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (session.user.role !== "SUPER_ADMIN" && session.user.chapterId !== chapterId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status") as "PENDING" | "APPROVED" | "REJECTED" | null;

  const submissions = await prisma.profileSubmission.findMany({
    where: {
      member: { chapterId },
      ...(status && { status }),
    },
    include: {
      member: { select: { id: true, firstName: true, lastName: true, company: true } },
      reviewer: { select: { firstName: true, lastName: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  // Count pending for badge
  const pendingCount = await prisma.profileSubmission.count({
    where: { member: { chapterId }, status: "PENDING" },
  });

  return NextResponse.json({ data: submissions, pendingCount });
}
```

**Step 2: Single submission endpoint (GET detail + PUT approve/reject)**

Create `src/app/api/chapters/[chapterId]/profile-submissions/[id]/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type RouteParams = { params: Promise<{ chapterId: string; id: string }> };

// GET submission detail with diff
export async function GET(request: NextRequest, { params }: RouteParams) {
  const session = await auth();
  const { chapterId, id } = await params;

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (session.user.role !== "SUPER_ADMIN" && session.user.chapterId !== chapterId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const submission = await prisma.profileSubmission.findFirst({
    where: { id, member: { chapterId } },
    include: {
      member: { select: { id: true, firstName: true, lastName: true, company: true } },
      reviewer: { select: { firstName: true, lastName: true } },
    },
  });

  if (!submission) {
    return NextResponse.json({ error: "Submission not found" }, { status: 404 });
  }

  // Get current profile for comparison
  const currentProfile = await prisma.memberProfile.findUnique({
    where: { memberId: submission.memberId },
  });

  return NextResponse.json({
    data: submission,
    currentProfile: currentProfile || null,
  });
}

// PUT approve or reject
export async function PUT(request: NextRequest, { params }: RouteParams) {
  const session = await auth();
  const { chapterId, id } = await params;

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (session.user.role !== "SUPER_ADMIN" && session.user.chapterId !== chapterId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await request.json();
  const { action, rejectReason } = body;

  if (!["approve", "reject"].includes(action)) {
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  }

  const submission = await prisma.profileSubmission.findFirst({
    where: { id, member: { chapterId }, status: "PENDING" },
  });

  if (!submission) {
    return NextResponse.json({ error: "Submission not found or already reviewed" }, { status: 404 });
  }

  if (action === "reject") {
    const updated = await prisma.profileSubmission.update({
      where: { id },
      data: {
        status: "REJECTED",
        reviewedBy: session.user.id,
        reviewedAt: new Date(),
        rejectReason: rejectReason || null,
      },
    });
    return NextResponse.json({ data: updated });
  }

  // Approve: write data to MemberProfile
  const profileData = submission.data as any;

  await prisma.$transaction([
    prisma.memberProfile.upsert({
      where: { memberId: submission.memberId },
      create: {
        memberId: submission.memberId,
        displayFirstName: profileData.displayFirstName,
        displayLastName: profileData.displayLastName,
        phone: profileData.phone || null,
        email: profileData.email || null,
        bniCategory: profileData.bniCategory || null,
        presentingCategory: profileData.presentingCategory || null,
        joinDate: profileData.joinDate ? new Date(profileData.joinDate) : null,
        productsServices: profileData.productsServices || null,
        businessDescription: profileData.businessDescription || null,
        officeAddress: profileData.officeAddress || undefined,
        photoUrl: profileData.photoUrl || null,
        companyLogoUrl: profileData.companyLogoUrl || null,
        videoUrl: profileData.videoUrl || null,
        productPhotos: profileData.productPhotos || [],
        dateOfBirth: profileData.dateOfBirth ? new Date(profileData.dateOfBirth) : null,
        maritalStatus: profileData.maritalStatus || null,
        spouse: profileData.spouse || undefined,
        children: profileData.children || undefined,
        parents: profileData.parents || undefined,
        residenceAddress: profileData.residenceAddress || undefined,
      },
      update: {
        displayFirstName: profileData.displayFirstName,
        displayLastName: profileData.displayLastName,
        phone: profileData.phone || null,
        email: profileData.email || null,
        bniCategory: profileData.bniCategory || null,
        presentingCategory: profileData.presentingCategory || null,
        joinDate: profileData.joinDate ? new Date(profileData.joinDate) : null,
        productsServices: profileData.productsServices || null,
        businessDescription: profileData.businessDescription || null,
        officeAddress: profileData.officeAddress || undefined,
        photoUrl: profileData.photoUrl || null,
        companyLogoUrl: profileData.companyLogoUrl || null,
        videoUrl: profileData.videoUrl || null,
        productPhotos: profileData.productPhotos || [],
        dateOfBirth: profileData.dateOfBirth ? new Date(profileData.dateOfBirth) : null,
        maritalStatus: profileData.maritalStatus || null,
        spouse: profileData.spouse || undefined,
        children: profileData.children || undefined,
        parents: profileData.parents || undefined,
        residenceAddress: profileData.residenceAddress || undefined,
      },
    }),
    prisma.profileSubmission.update({
      where: { id },
      data: {
        status: "APPROVED",
        reviewedBy: session.user.id,
        reviewedAt: new Date(),
      },
    }),
  ]);

  return NextResponse.json({ data: { status: "APPROVED" } });
}
```

**Step 3: Commit**

```bash
git add src/app/api/chapters/
git commit -m "feat: add profile submission review API (list, detail, approve/reject)"
```

---

## Task 9: VP Approval Dashboard — Frontend Pages

**Files:**
- Create: `src/app/(dashboard)/profile-reviews/page.tsx`
- Create: `src/app/(dashboard)/profile-reviews/[id]/page.tsx`
- Create: `src/app/(dashboard)/profile-reviews/[id]/SubmissionReview.tsx`
- Modify: `src/constants/routes.ts`
- Create: `src/hooks/useProfileSubmissions.ts`

**Step 1: Create the React Query hook**

Create `src/hooks/useProfileSubmissions.ts`:

```typescript
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

interface ProfileSubmission {
  id: string;
  memberId: string;
  data: any;
  files: any;
  status: "PENDING" | "APPROVED" | "REJECTED";
  diff: any;
  reviewedBy: string | null;
  reviewer: { firstName: string; lastName: string } | null;
  reviewedAt: string | null;
  rejectReason: string | null;
  createdAt: string;
  member: {
    id: string;
    firstName: string;
    lastName: string;
    company: string;
  };
}

export function useProfileSubmissions(chapterId: string | null, status?: string) {
  return useQuery({
    queryKey: ["profile-submissions", chapterId, status],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (status) params.set("status", status);

      const res = await fetch(
        `/api/chapters/${chapterId}/profile-submissions?${params}`
      );
      if (!res.ok) throw new Error("Failed to fetch submissions");
      return res.json() as Promise<{ data: ProfileSubmission[]; pendingCount: number }>;
    },
    enabled: !!chapterId,
  });
}

export function useProfileSubmission(chapterId: string | null, id: string | null) {
  return useQuery({
    queryKey: ["profile-submission", chapterId, id],
    queryFn: async () => {
      const res = await fetch(
        `/api/chapters/${chapterId}/profile-submissions/${id}`
      );
      if (!res.ok) throw new Error("Failed to fetch submission");
      return res.json() as Promise<{ data: ProfileSubmission; currentProfile: any }>;
    },
    enabled: !!chapterId && !!id,
  });
}

export function useReviewSubmission() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      chapterId,
      id,
      action,
      rejectReason,
    }: {
      chapterId: string;
      id: string;
      action: "approve" | "reject";
      rejectReason?: string;
    }) => {
      const res = await fetch(
        `/api/chapters/${chapterId}/profile-submissions/${id}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, rejectReason }),
        }
      );
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Review failed");
      }
      return res.json();
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["profile-submissions", variables.chapterId] });
      queryClient.invalidateQueries({ queryKey: ["profile-submission", variables.chapterId, variables.id] });
    },
  });
}

export type { ProfileSubmission };
```

**Step 2: Create the submissions list page**

Create `src/app/(dashboard)/profile-reviews/page.tsx`:

```typescript
"use client";

import { useState } from "react";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useProfileSubmissions } from "@/hooks/useProfileSubmissions";
import { Badge } from "@/components/ui/badge";
import { Loader2, AlertCircle, FileText, Clock, CheckCircle, XCircle } from "lucide-react";
import Link from "next/link";

const STATUS_CONFIG = {
  PENDING: { label: "Pending", icon: Clock, variant: "secondary" as const, color: "text-amber-500" },
  APPROVED: { label: "Approved", icon: CheckCircle, variant: "default" as const, color: "text-emerald-500" },
  REJECTED: { label: "Rejected", icon: XCircle, variant: "outline" as const, color: "text-red-500" },
};

export default function ProfileReviewsPage() {
  const { selectedChapterId: chapterId } = useChapterContext();
  const [statusFilter, setStatusFilter] = useState<string>("");
  const { data, isLoading, error } = useProfileSubmissions(chapterId ?? null, statusFilter || undefined);

  if (!chapterId) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <AlertCircle className="h-12 w-12 text-yellow-500 mb-4" />
        <h2 className="text-xl font-semibold mb-2">No Chapter Selected</h2>
        <p className="text-gray-500">Please select a chapter to view profile reviews.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Profile Reviews</h1>
          <p className="text-gray-500 text-sm mt-1">
            Review and approve member profile submissions
            {data?.pendingCount ? ` (${data.pendingCount} pending)` : ""}
          </p>
        </div>
      </div>

      {/* Status Filter */}
      <div className="flex gap-2 mb-4">
        {["", "PENDING", "APPROVED", "REJECTED"].map((s) => (
          <button
            key={s}
            onClick={() => setStatusFilter(s)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              statusFilter === s
                ? "bg-bni-red text-white"
                : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"
            }`}
          >
            {s || "All"}
          </button>
        ))}
      </div>

      {isLoading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
        </div>
      )}

      {error && (
        <div className="text-center py-12 text-red-500">Failed to load submissions</div>
      )}

      {data && data.data.length === 0 && (
        <div className="text-center py-12">
          <FileText className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500">No submissions found</p>
        </div>
      )}

      {data && data.data.length > 0 && (
        <div className="space-y-2">
          {data.data.map((submission) => {
            const config = STATUS_CONFIG[submission.status];
            const Icon = config.icon;

            return (
              <Link
                key={submission.id}
                href={`/profile-reviews/${submission.id}`}
                className="flex items-center gap-4 p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:border-bni-red/30 transition-all group"
              >
                <Icon className={`w-5 h-5 ${config.color} shrink-0`} />
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-gray-900 dark:text-white">
                    {submission.member.firstName} {submission.member.lastName}
                  </p>
                  <p className="text-sm text-gray-500">
                    {submission.member.company} &middot;{" "}
                    {new Date(submission.createdAt).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
                <Badge variant={config.variant}>{config.label}</Badge>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
```

**Step 3: Create the submission review page (diff view)**

Create `src/app/(dashboard)/profile-reviews/[id]/page.tsx`:

```typescript
"use client";

import { use } from "react";
import { SubmissionReview } from "./SubmissionReview";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default function SubmissionReviewPage({ params }: PageProps) {
  const { id } = use(params);
  return <SubmissionReview submissionId={id} />;
}
```

Create `src/app/(dashboard)/profile-reviews/[id]/SubmissionReview.tsx`:

```typescript
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useProfileSubmission, useReviewSubmission } from "@/hooks/useProfileSubmissions";
import { ArrowLeft, CheckCircle, XCircle, Loader2, AlertCircle, Image, Video } from "lucide-react";
import Link from "next/link";

const FIELD_LABELS: Record<string, string> = {
  displayFirstName: "Display First Name",
  displayLastName: "Display Last Name",
  companyName: "Company Name",
  phone: "Phone Number",
  email: "Email",
  bniCategory: "BNI Category",
  presentingCategory: "Presenting Category",
  joinDate: "Join Date",
  productsServices: "Products / Services",
  businessDescription: "Business Description",
  officeAddress: "Office Address",
  photoUrl: "Member Photo",
  companyLogoUrl: "Company Logo",
  videoUrl: "Product/Service Video",
  productPhotos: "Product Photos",
  dateOfBirth: "Date of Birth",
  maritalStatus: "Marital Status",
  spouse: "Spouse Details",
  children: "Children Details",
  parents: "Parents Details",
  residenceAddress: "Residence Address",
};

function formatValue(key: string, value: any): React.ReactNode {
  if (value === null || value === undefined || value === "") return <span className="text-gray-400 italic">Not provided</span>;

  if (key === "photoUrl" || key === "companyLogoUrl") {
    return (
      <img
        src={`/api/uploads/${value.replace("/uploads/", "")}`}
        alt={key}
        className="w-24 h-24 object-cover rounded-lg"
      />
    );
  }

  if (key === "videoUrl") {
    return (
      <div className="flex items-center gap-2 text-sm">
        <Video className="w-4 h-4" />
        <span className="truncate">{value}</span>
      </div>
    );
  }

  if (key === "productPhotos" && Array.isArray(value)) {
    return (
      <div className="flex gap-2 flex-wrap">
        {value.map((url: string, i: number) => (
          <img
            key={i}
            src={`/api/uploads/${url.replace("/uploads/", "")}`}
            alt={`Product ${i + 1}`}
            className="w-16 h-16 object-cover rounded"
          />
        ))}
      </div>
    );
  }

  if (key === "officeAddress" || key === "residenceAddress") {
    const addr = value as any;
    const parts = [addr.line1, addr.line2, addr.area, addr.city, addr.state, addr.country].filter(Boolean);
    return <span className="text-sm">{parts.join(", ") || "Not provided"}</span>;
  }

  if (key === "spouse") {
    const s = value as any;
    return <span className="text-sm">{s.name || "N/A"} {s.dob ? `(DOB: ${s.dob})` : ""} {s.anniversary ? `(Ann: ${s.anniversary})` : ""}</span>;
  }

  if (key === "children" && Array.isArray(value)) {
    return (
      <ul className="text-sm space-y-1">
        {value.map((c: any, i: number) => (
          <li key={i}>{c.name} {c.dob ? `(DOB: ${c.dob})` : ""}</li>
        ))}
      </ul>
    );
  }

  if (key === "parents") {
    const p = value as any;
    return (
      <div className="text-sm space-y-1">
        {p.motherName && <div>Mother: {p.motherName} {p.motherDob ? `(${p.motherDob})` : ""}</div>}
        {p.fatherName && <div>Father: {p.fatherName} {p.fatherDob ? `(${p.fatherDob})` : ""}</div>}
      </div>
    );
  }

  return <span className="text-sm">{String(value)}</span>;
}

export function SubmissionReview({ submissionId }: { submissionId: string }) {
  const { selectedChapterId: chapterId } = useChapterContext();
  const { data, isLoading, error } = useProfileSubmission(chapterId ?? null, submissionId);
  const reviewMutation = useReviewSubmission();
  const router = useRouter();
  const [rejectReason, setRejectReason] = useState("");
  const [showReject, setShowReject] = useState(false);

  if (!chapterId) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <AlertCircle className="h-12 w-12 text-yellow-500 mb-4" />
        <p>No chapter selected</p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
      </div>
    );
  }

  if (error || !data?.data) {
    return <div className="text-center py-12 text-red-500">Failed to load submission</div>;
  }

  const submission = data.data;
  const currentProfile = data.currentProfile;
  const submittedData = submission.data as Record<string, any>;
  const diff = (submission.diff || {}) as Record<string, { old: any; new: any }>;
  const isPending = submission.status === "PENDING";

  // Build all fields for display
  const allFields = Object.keys(FIELD_LABELS);

  const handleApprove = async () => {
    await reviewMutation.mutateAsync({
      chapterId: chapterId!,
      id: submissionId,
      action: "approve",
    });
    router.push("/profile-reviews");
  };

  const handleReject = async () => {
    await reviewMutation.mutateAsync({
      chapterId: chapterId!,
      id: submissionId,
      action: "reject",
      rejectReason,
    });
    router.push("/profile-reviews");
  };

  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <Link href="/profile-reviews">
            <button className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800">
              <ArrowLeft className="w-5 h-5 text-gray-500" />
            </button>
          </Link>
          <div>
            <h1 className="text-xl font-bold text-gray-900 dark:text-white">
              {submission.member.firstName} {submission.member.lastName}
            </h1>
            <p className="text-sm text-gray-500">
              Submitted {new Date(submission.createdAt).toLocaleDateString("en-IN", {
                day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit",
              })}
            </p>
          </div>
        </div>
      </div>

      {/* Diff Table */}
      <div className="border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden mb-6">
        <div className="grid grid-cols-3 bg-gray-50 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
          <div className="px-4 py-2 text-sm font-semibold text-gray-500">Field</div>
          <div className="px-4 py-2 text-sm font-semibold text-gray-500">Current</div>
          <div className="px-4 py-2 text-sm font-semibold text-gray-500">Submitted</div>
        </div>

        {allFields.map((field) => {
          const isChanged = diff && field in diff;
          const currentVal = isChanged ? diff[field].old : (currentProfile as any)?.[field] ?? null;
          const newVal = submittedData[field];

          // Skip fields not in submission
          if (newVal === undefined && !isChanged) return null;

          return (
            <div
              key={field}
              className={`grid grid-cols-3 border-b border-gray-100 dark:border-gray-800 ${
                isChanged ? "bg-amber-50/50 dark:bg-amber-900/10" : ""
              }`}
            >
              <div className="px-4 py-3 text-sm font-medium text-gray-700 dark:text-gray-300">
                {FIELD_LABELS[field] || field}
                {isChanged && <span className="ml-1 text-amber-500 text-xs">changed</span>}
              </div>
              <div className="px-4 py-3">{formatValue(field, currentVal)}</div>
              <div className="px-4 py-3">{formatValue(field, newVal)}</div>
            </div>
          );
        })}
      </div>

      {/* Action Buttons */}
      {isPending && (
        <div className="flex gap-3">
          <button
            onClick={handleApprove}
            disabled={reviewMutation.isPending}
            className="flex-1 flex items-center justify-center gap-2 py-3 bg-emerald-600 text-white rounded-xl font-medium hover:bg-emerald-700 transition-colors disabled:opacity-50"
          >
            {reviewMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
            Approve
          </button>

          {!showReject ? (
            <button
              onClick={() => setShowReject(true)}
              className="flex-1 flex items-center justify-center gap-2 py-3 border border-red-300 text-red-600 rounded-xl font-medium hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
            >
              <XCircle className="w-4 h-4" />
              Reject
            </button>
          ) : (
            <div className="flex-1 space-y-2">
              <textarea
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Reason for rejection (optional)..."
                rows={2}
                className="w-full px-3 py-2 rounded-lg border border-red-200 dark:border-red-800 text-sm focus:outline-none focus:ring-2 focus:ring-red-500/50"
              />
              <div className="flex gap-2">
                <button
                  onClick={handleReject}
                  disabled={reviewMutation.isPending}
                  className="flex-1 py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700 disabled:opacity-50"
                >
                  Confirm Reject
                </button>
                <button
                  onClick={() => setShowReject(false)}
                  className="px-3 py-2 text-sm text-gray-500 hover:text-gray-700"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Already reviewed */}
      {!isPending && (
        <div className={`p-4 rounded-xl ${
          submission.status === "APPROVED"
            ? "bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800"
            : "bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800"
        }`}>
          <p className="font-medium">
            {submission.status === "APPROVED" ? "Approved" : "Rejected"}
            {submission.reviewer && ` by ${submission.reviewer.firstName} ${submission.reviewer.lastName}`}
            {submission.reviewedAt && ` on ${new Date(submission.reviewedAt).toLocaleDateString("en-IN")}`}
          </p>
          {submission.rejectReason && (
            <p className="text-sm text-red-600 mt-1">Reason: {submission.rejectReason}</p>
          )}
        </div>
      )}
    </div>
  );
}
```

**Step 4: Add "Profile Reviews" to the sidebar navigation**

Modify `src/constants/routes.ts` — add to `DASHBOARD_NAV` array (after "Members"):

```typescript
  {
    title: "Profile Reviews",
    href: "/profile-reviews",
    icon: FileText,
    description: "Review member profile submissions",
  },
```

And add `FileText` to the imports from lucide-react.

**Step 5: Commit**

```bash
git add src/app/\(dashboard\)/profile-reviews/ src/hooks/useProfileSubmissions.ts src/constants/routes.ts
git commit -m "feat: add VP profile review dashboard with diff view"
```

---

## Task 10: Google Places Autocomplete Setup

**Files:**
- Create: `src/app/profile/[token]/[memberId]/GooglePlacesScript.tsx`
- Modify: `src/app/profile/[token]/[memberId]/ProfileForm.tsx`

**Step 1: Create Google Places script loader**

Create `src/app/profile/[token]/[memberId]/GooglePlacesScript.tsx`:

```typescript
"use client";

import Script from "next/script";

export function GooglePlacesScript() {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

  if (!apiKey) return null;

  return (
    <Script
      src={`https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places`}
      strategy="lazyOnload"
    />
  );
}
```

**Step 2: Add the script to ProfileForm**

In `ProfileForm.tsx`, import and render `<GooglePlacesScript />` at the top of the component's return, just before the main div.

**Step 3: Add env var placeholder**

Add to `.env.example` (or document):

```
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=your-api-key-here
```

**Step 4: Commit**

```bash
git add src/app/profile/ .env.example
git commit -m "feat: add Google Places autocomplete for address fields"
```

---

## Task 11: Next.js Config for File Uploads

**Files:**
- Modify: `next.config.ts`

**Step 1: Configure body size limit for API routes**

The default Next.js body size limit is 1MB. For 100MB video uploads, we need to increase it. In Next.js 16 with App Router, this is done per-route via `route.ts` exports.

Add to the upload route (`src/app/api/public/[token]/upload/route.ts`):

```typescript
export const config = {
  api: {
    bodyParser: false,
  },
};
```

Actually, with App Router + formData, Next.js handles large uploads natively. But we should set `maxDuration` for the upload route if on Vercel (not applicable here since we're self-hosted, but good practice).

No changes needed — Next.js App Router handles formData without body parser limits on self-hosted deployments.

**Step 2: Commit (skip if no changes)**

---

## Task 12: Build Verification & Smoke Test

**Step 1: Run Prisma generate**

```bash
npx prisma generate
```

Expected: Success

**Step 2: Run the build**

```bash
npm run build
```

Expected: Build succeeds with no type errors

**Step 3: Test locally**

```bash
npm run dev
```

Verify:
1. Visit `/profile/kR7xmP2qN4vW8L1y9bT3cF` — should show member selector
2. Click a member — should show the profile form
3. Fill form and click Submit — should show OTP modal
4. Check `/profile-reviews` in dashboard — should show the new nav item
5. File uploads work (photo, logo)

**Step 4: Final commit if any fixes needed**

```bash
git add -A
git commit -m "fix: address build issues from profile feature"
```

---

## Summary

| Task | What | Files |
|------|------|-------|
| 1 | Prisma schema (3 new models) | `prisma/schema.prisma` |
| 2 | File upload infrastructure | `src/lib/upload.ts`, API route, Docker config |
| 3 | OTP email service | `src/lib/otp.ts`, `src/lib/email.ts` |
| 4 | Zod validation schema | `src/lib/validations/profile.ts` |
| 5 | Public API endpoints | 5 API routes under `src/app/api/public/` |
| 6 | Member selector page | `src/app/profile/[token]/` |
| 7 | Profile form (main feature) | `src/app/profile/[token]/[memberId]/` |
| 8 | VP review API endpoints | 2 API routes under `src/app/api/chapters/` |
| 9 | VP review dashboard pages | `src/app/(dashboard)/profile-reviews/` |
| 10 | Google Places autocomplete | Script loader + env var |
| 11 | Next.js config tweaks | `next.config.ts` |
| 12 | Build verification | Smoke test |
