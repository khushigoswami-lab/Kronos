# Per-Member Intro Media for Weekly Presentation Slide

## Context

The Weekly Presentation Member Slide (`slide_46_weekly_presentation`) gives each presenting BNI member a 30-second slot. Today each slide shows the member's photo + name + business info with a countdown timer. We want to let members attach richer content to play during that 30-second window:

1. **No media** → current PHOTO MODE (no change).
2. **1–8 photos** → stitch into a crossfaded slideshow video that fills exactly the timer duration. Silent.
3. **Video (any length)** → trim from start to `min(video_duration, timer)`. Keep audio. Shorter-than-timer videos hold last frame naturally.

When both video and photos exist on a member, **video wins**.

**Key design choices already decided:**
- Processing happens in the Python ppt-service at slide-generation time (reuses existing `ffmpeg` dependency).
- Output cached per-member per-timer-duration with content-hash invalidation (same pattern as the existing countdown-video cache).
- Photo slideshow: contain-with-black-bars aspect (no cropping), 0.3s crossfades between photos, silent audio stream.
- Video trim: re-encoded from start with H.264/AAC; PowerPoint holds last frame when clip ends (current `fill="hold"` countdown behavior keeps timer visible).
- Timer mechanics are already correct: countdown doesn't auto-advance, holds at 0, back-button rewinds-then-prev. No changes to the badge XML.

**Initial rollout:** admin pushes files via SSH and runs a CLI script to associate them with members (skipping OTP and `ProfileSubmission`). The formal self-service upload page at `/profile/[token]/[memberId]` is already live (OTP-gated, review queue) and becomes the ongoing path after initial rollout — no UX work needed there.

## What already exists (reuse, do not rebuild)

- `MemberProfile.productServiceVideo` (string URL, mp4/webm/mov, ≤100 MB) and `MemberProfile.productPhotos` (JSON string array, ≤8 entries). See `prisma/schema.prisma` lines ~458-518.
- Upload endpoint `/api/profile/upload` with MIME + size validation → saves under `public/uploads/profile/{videos,photos,products}/`.
- Self-service page at `src/app/profile/[token]/[memberId]/page.tsx` (OTP gate, `ProfileSubmission` review).
- ppt-service `ffmpeg` binary and countdown-cache pattern: [`ppt-service/theme.py:85-128`](../../ppt-service/theme.py#L85-L128) (`generate_countdown_video`).
- Existing VIDEO MODE layout in [`ppt-service/templates_weekly.py:132-449`](../../ppt-service/templates_weekly.py#L132-L449) with `_add_video_with_black_bg()` — autoplays on slide entry. Triggered by `has_video` at line 153.
- `video_path` is already wired from DB → JSON → template in [`src/lib/ppt/generators/rules-based.ts:75`](../../src/lib/ppt/generators/rules-based.ts#L75) — the path just doesn't resolve inside the ppt-service container today (see volume issue below).

## Implementation

### Step 1 — Docker volume (blocker; do first)

`public/uploads/profile/` is written by the `app` container but not mounted into `ppt-service`. Without this fix, any `productServiceVideo` or `productPhotos` path sent to ppt-service resolves to a non-existent file and silently falls through to PHOTO MODE.

Edit `docker-compose.yml` and `docker-compose.prod.yml`:
- Add named volume `profile_uploads` to the bottom `volumes:` block.
- Mount `profile_uploads:/app/public/uploads/profile` on both the `app` service (line ~17) and `ppt-service` (line ~105), alongside the existing `member_photos` mount.
- On the prod server after deploy: if files already exist in the `app` container at that path, `docker cp` them into the fresh volume before the first render.

### Step 2 — `ppt-service/member_intro_media.py` (new)

Signature:
```python
def prepare_intro_media(
    member_id: str,
    product_service_video: str | None,
    product_photos: list[str] | None,
    timer_seconds: int,
    cache_dir: str,
) -> Path | None
```

**Precedence:** if `product_service_video` exists on disk → video branch. Else if `product_photos` has ≥1 existing file → photos branch. Else return `None`.

**Cache key:** sha256 of `f"v1|{member_id}|{timer_seconds}|video:{path}:{mtime_ns}:{size}|photos:…"`. Output path: `{cache_dir}/intro_{member_id}_{timer}s_{sha256[:16]}.mp4`. Return existing file if present.

**Concurrency:** `fcntl.flock` on a sibling `.lock` file, write to `.tmp` then `os.replace()` — two concurrent renders of the same member block the loser on the lock, which then finds the completed file.

**Video branch:**
```
ffmpeg -y -ss 0 -i IN -t TIMER \
  -c:v libx264 -preset fast -pix_fmt yuv420p \
  -c:a aac -b:a 128k \
  -movflags +faststart OUT.mp4.tmp
```

**Photos branch — N=1:** silent still-to-video with letterbox:
```
ffmpeg -y -loop 1 -t TIMER -i P1 \
  -vf "scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1" \
  -r 30 -c:v libx264 -preset fast -pix_fmt yuv420p -an \
  -movflags +faststart OUT.mp4.tmp
```

**Photos branch — N≥2:** per-photo duration `D = TIMER / N`, crossfade `X = min(0.3, D * 0.25)`. Each input looped for `D + X`. Build `xfade` filter graph programmatically; `offset_k = (k+1) * D - X`. Example for N=3, timer=30, D=10, X=0.3:
```
ffmpeg -y \
  -loop 1 -t 10.3 -i P1 -loop 1 -t 10.3 -i P2 -loop 1 -t 10.3 -i P3 \
  -filter_complex "
    [0:v]scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=30[v0];
    [1:v]scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=30[v1];
    [2:v]scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=30[v2];
    [v0][v1]xfade=transition=fade:duration=0.3:offset=9.7[vx1];
    [vx1][v2]xfade=transition=fade:duration=0.3:offset=19.4[vout]
  " \
  -map "[vout]" -t 30 \
  -c:v libx264 -preset fast -pix_fmt yuv420p -an \
  -movflags +faststart OUT.mp4.tmp
```

1280×720 fits the existing VIDEO MODE right panel aspect and keeps files small. `-an` on photos output (spec: silent).

### Step 3 — Wire into template (`ppt-service/templates_weekly.py`)

Right after `timer = int(data.get('timer', 30))` at [line 150](../../ppt-service/templates_weekly.py#L150) and *before* the `has_video` check at line 153, insert:

```python
from member_intro_media import prepare_intro_media
intro = prepare_intro_media(
    member_id=data.get('member_id', data.get('name', 'unknown')),
    product_service_video=data.get('productServiceVideo') or None,
    product_photos=data.get('productPhotos') or [],
    timer_seconds=timer,
    cache_dir=os.path.join(os.path.dirname(__file__), 'static', 'assets', 'members'),
)
if intro:
    data = {**data, 'video_path': str(intro)}
    video_path = str(intro)
```

No other changes — the existing `has_video` / VIDEO MODE / countdown badge code path takes over unchanged. Apply the same 3-line insert to the R&T template if it shares the same generator (same `video_path` contract, different `timer`).

### Step 4 — Next.js payload wiring

Touch files:

- **[`src/lib/ppt/types.ts`](../../src/lib/ppt/types.ts)** — extend `MemberForSlide.profile` with `productPhotos?: string[] | null`, add `id: string` to `MemberForSlide` itself (replaces the current `MemberWithId` split for this purpose). Add a `resolveUploadPath()` function alongside `resolvePhotoPath()` at line 38 — same mapping logic (`/uploads/**` → `process.cwd() + /public/uploads/**`), exported for use with profile-uploaded media.
- **[`src/lib/ppt/generators/rules-based.ts`](../../src/lib/ppt/generators/rules-based.ts)** — at the weekly card at lines 65-79 and R&T card at 120-136, add three fields:
  ```ts
  member_id: member?.id ?? "",
  productServiceVideo: resolveUploadPath(profile?.productServiceVideo),
  productPhotos: Array.isArray(profile?.productPhotos)
    ? (profile!.productPhotos as string[]).map(resolveUploadPath).filter(Boolean)
    : [],
  ```
  Keep existing `video_path` field so nothing else regresses.
- **Prisma selects** that feed `MemberForSlide[]` — add `id: true` to the outer member select and `productPhotos: true` to the profile select. Call sites: [`src/app/api/ppt/auto-generate/route.ts:35`](../../src/app/api/ppt/auto-generate/route.ts#L35), [`src/lib/ppt/generators/designation.ts:33`](../../src/lib/ppt/generators/designation.ts#L33), and the manual card construction in [`src/app/(dashboard)/ppt-builder/page.tsx`](../../src/app/(dashboard)/ppt-builder/page.tsx) (~lines 893, 945 — mirror the same 3-field addition).

### Step 5 — Admin SSH CLI (`scripts/set-member-intro-media.ts`, new)

```
npx tsx scripts/set-member-intro-media.ts \
  --member-id <uuid> \
  [--video /host/path/to/clip.mp4] \
  [--photos /host/p1.jpg,/host/p2.png,...]
```

Behavior:
1. Load `MemberProfile` by member id; abort if missing.
2. Validate with the same rules as `/api/profile/upload` — extract the constants to a new `src/lib/validations/profile-uploads.ts` and import from both route and script (video ≤100 MB, photo ≤10 MB, ≤8 photos, accepted extensions).
3. Copy files into `public/uploads/profile/videos/` or `public/uploads/profile/products/` with name `${memberId}-${randomUUID()}.${ext}`.
4. Idempotence: sha256 each source; if the existing DB value already points to a file whose hash matches, skip the copy.
5. Direct Prisma update — `MemberProfile.productServiceVideo` (URL string) and/or `productPhotos` (string[] JSON). No OTP, no `ProfileSubmission` row.
6. If the script runs on the host rather than inside a container, `docker cp` the files into the running `app` container (or document that it must be run via `docker exec`).

Follow the Prisma-client pattern from [`scripts/fetch-report.ts`](../../scripts/fetch-report.ts).

## Critical files to create or modify

- **New:** `ppt-service/member_intro_media.py` — ffmpeg prep, cache, lock.
- **New:** `scripts/set-member-intro-media.ts` — admin CLI.
- **New:** `src/lib/validations/profile-uploads.ts` — shared size/MIME rules.
- **Modified:** `ppt-service/templates_weekly.py` — 3-line insert before `has_video` gate.
- **Modified:** `src/lib/ppt/types.ts` — `resolveUploadPath`, extend `MemberForSlide`.
- **Modified:** `src/lib/ppt/generators/rules-based.ts` — card-field additions (weekly + R&T).
- **Modified:** `src/app/api/ppt/auto-generate/route.ts`, `src/lib/ppt/generators/designation.ts`, `src/app/(dashboard)/ppt-builder/page.tsx` — Prisma selects + card builds.
- **Modified:** `docker-compose.yml` and `docker-compose.prod.yml` — `profile_uploads` named volume mounted into both `app` and `ppt-service`.

## Verification

Run in order:

1. **Unit smoke — ffmpeg:**
   - Trim a 90s mp4: `ffmpeg -y -ss 0 -i sample90s.mp4 -t 30 -c:v libx264 -c:a aac out.mp4` — verify 30s, audio present in VLC.
   - Stitch 3 JPEGs with the N=3 command above — verify 30s, fades visible, silent.
2. **Volume mount:** `docker exec ppt-service ls /app/public/uploads/profile/videos` — path exists after deploy.
3. **End-to-end video (case 3):** seed a member with `scripts/set-member-intro-media.ts --video`; generate a weekly PPT; open in PowerPoint. Confirm VIDEO MODE renders, video plays with audio on slide entry, countdown ticks 30→0, after video ends last frame holds until next click.
4. **End-to-end photos (case 2):** same flow with `--photos p1,p2,p3`; confirm 30s silent slideshow with crossfades and black letterbox bars on portrait sources.
5. **N=1 photo:** confirm still image for full 30s.
6. **Fallback (case 1):** clear both fields; confirm PHOTO MODE renders unchanged.
7. **Cache hit:** generate same PPT twice within a minute — second run logs zero ffmpeg spawns, returns cached `intro_*.mp4`.
8. **Cache invalidation:** `touch` a source photo, regenerate — new sha256 in filename, ffmpeg runs again.
9. **Concurrency:** launch two `/generate-full` jobs for the same chapter simultaneously; verify only one ffmpeg per (member, timer) in `ps`, both jobs succeed.
10. **R&T slide:** confirm the same member's intro also plays on `slide_66_referrals_testimonials` with `timer=15` (different cache file, shorter trim).

## Out of scope (confirmed)

- Formal profile-page upload UX — already live.
- `ProfileSubmission` moderation flow — already live.
- Any changes to countdown timer mechanics or navigation behavior.
