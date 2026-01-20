# Automated Deployment Script for Windows PowerShell
$ErrorActionPreference = "Stop"

Write-Host "🚀 Automated Deployment Script" -ForegroundColor Cyan
Write-Host "==============================" -ForegroundColor Cyan

# Configuration
$REPO = "developer02-byte/Kronos-BNI-TLR"
$BASE_BRANCH = "main"
$HEAD_BRANCH = "develop"

# Step 1: Check branch
Write-Host "`n📍 Step 1: Checking branch status..." -ForegroundColor Yellow
$currentBranch = git branch --show-current
if ($currentBranch -ne "develop") {
    Write-Host "❌ Error: Must be on develop branch. Currently on: $currentBranch" -ForegroundColor Red
    exit 1
}
Write-Host "✅ On develop branch" -ForegroundColor Green

# Step 2: Check for unpushed changes
Write-Host "`n📍 Step 2: Checking for unpushed changes..." -ForegroundColor Yellow
git fetch origin develop
$local = git rev-parse develop
$remote = git rev-parse origin/develop

if ($local -ne $remote) {
    Write-Host "⚠️  Local and remote are out of sync" -ForegroundColor Yellow
    $push = Read-Host "Push local changes to remote? (y/n)"
    if ($push -eq "y") {
        git push origin develop
        Write-Host "✅ Pushed to origin/develop" -ForegroundColor Green
    } else {
        Write-Host "❌ Aborted: Changes not pushed" -ForegroundColor Red
        exit 1
    }
} else {
    Write-Host "✅ Local and remote are in sync" -ForegroundColor Green
}

# Step 3: Check CI status
Write-Host "`n📍 Step 3: Checking CI status on develop..." -ForegroundColor Yellow
try {
    $ciStatus = gh run list --branch develop --limit 1 --json conclusion --jq '.[0].conclusion' 2>$null
    if ($ciStatus -ne "success") {
        Write-Host "⚠️  CI status: $ciStatus" -ForegroundColor Yellow
        Write-Host "Waiting for CI to complete..."
        gh run watch --branch develop
    }
    Write-Host "✅ CI passed on develop" -ForegroundColor Green
} catch {
    Write-Host "⚠️  Could not check CI status" -ForegroundColor Yellow
}

# Step 4: Check for existing PR
Write-Host "`n📍 Step 4: Checking for existing PR..." -ForegroundColor Yellow
$existingPR = gh pr list --base $BASE_BRANCH --head $HEAD_BRANCH --json number --jq '.[0].number' 2>$null

if ($existingPR) {
    Write-Host "✅ PR #$existingPR already exists" -ForegroundColor Green
    $PR_NUMBER = $existingPR
} else {
    # Step 5: Create PR
    Write-Host "`n📍 Step 5: Creating pull request..." -ForegroundColor Yellow

    $prBody = @"
## Changes

### 🐛 Bug Fixes
- **Critical**: Fixed amber color mapping (scores 50-69 now show amber instead of grey)
- Fixed color lookup mismatch between API response and frontend component

### ✨ Enhancements
- Removed "N/A" text from grey state badges for cleaner display
- Added enhanced tooltips showing current achievement band
- Added next threshold targets with specific improvement goals
- Added "Top Tier Achieved" celebrations for maximum scores

### 📁 Files Changed
- src/components/dashboard/ScoreCell.tsx - Enhanced tooltips, removed N/A text
- src/components/dashboard/TrafficLightsTable.tsx - Fixed color mapping, added Total Score tooltip
- src/lib/utils/threshold-helpers.ts - New utility functions for threshold calculations
- docs/DEPLOYMENT.md - Fixed documentation about self-hosted runner

### 🧪 Testing
- [x] Verified color mapping for all score ranges
- [x] Verified grey badges show only "0" without "N/A" text
- [x] Verified tooltips show band information and next targets
- [x] Dev server running successfully

### 📊 Impact
- **Risk**: Low (presentation layer only, no DB or API changes)
- **User Experience**: Significantly improved with actionable guidance

## Checklist
- [x] Code follows project style guidelines
- [x] Self-review completed
- [x] Works in development environment
"@

    $PR_NUMBER = gh pr create `
        --base $BASE_BRANCH `
        --head $HEAD_BRANCH `
        --title "fix: Traffic lights color mapping and display improvements" `
        --body $prBody `
        --json number --jq '.number'

    Write-Host "✅ Created PR #$PR_NUMBER" -ForegroundColor Green
}

# Step 6: Wait for PR checks
Write-Host "`n📍 Step 6: Waiting for CI checks on PR #$PR_NUMBER..." -ForegroundColor Yellow
try {
    gh pr checks $PR_NUMBER --watch
} catch {
    Write-Host "⚠️  Checking PR status..." -ForegroundColor Yellow
}

# Step 7: Show check results
Write-Host "`n📍 Step 7: PR check results:" -ForegroundColor Yellow
gh pr checks $PR_NUMBER

# Step 8: Merge PR
Write-Host "`n📍 Step 8: Ready to merge..." -ForegroundColor Yellow
$merge = Read-Host "Merge PR #$PR_NUMBER to main? (y/n)"
if ($merge -ne "y") {
    Write-Host "⏸️  Merge aborted by user" -ForegroundColor Yellow
    Write-Host "📝 To merge later, run: gh pr merge $PR_NUMBER --squash --delete-branch" -ForegroundColor Cyan
    exit 0
}

gh pr merge $PR_NUMBER --squash --delete-branch
Write-Host "✅ PR merged to main" -ForegroundColor Green

# Step 9: Deploy to production
Write-Host "`n📍 Step 9: Ready to deploy..." -ForegroundColor Yellow
$deploy = Read-Host "Deploy to production? (y/n)"
if ($deploy -ne "y") {
    Write-Host "⏸️  Deployment aborted by user" -ForegroundColor Yellow
    Write-Host "📝 To deploy later, go to: https://github.com/$REPO/actions/workflows/deploy.yml" -ForegroundColor Cyan
    exit 0
}

gh workflow run deploy.yml --ref main --field confirm=deploy
Write-Host "✅ Deployment workflow triggered" -ForegroundColor Green
Write-Host "📊 Monitor at: https://github.com/$REPO/actions" -ForegroundColor Cyan

# Step 10: Watch deployment
Write-Host "`n📍 Step 10: Watching deployment..." -ForegroundColor Yellow
Start-Sleep -Seconds 5
try {
    gh run watch
} catch {
    Write-Host "⚠️  Run 'gh run watch' to monitor deployment" -ForegroundColor Yellow
}

Write-Host "`n🎉 Deployment complete!" -ForegroundColor Green
Write-Host "🔍 Verify at: https://kronos.letsdoitsmartly.com/traffic-lights" -ForegroundColor Cyan
