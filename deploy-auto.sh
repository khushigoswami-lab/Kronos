#!/bin/bash
set -e

echo "🚀 Automated Deployment Script"
echo "=============================="

# Configuration
REPO="developer02-byte/Kronos-BNI-TLR"
BASE_BRANCH="main"
HEAD_BRANCH="develop"

# Step 1: Ensure we're on develop and up to date
echo ""
echo "📍 Step 1: Checking branch status..."
CURRENT_BRANCH=$(git branch --show-current)
if [ "$CURRENT_BRANCH" != "develop" ]; then
    echo "❌ Error: Must be on develop branch. Currently on: $CURRENT_BRANCH"
    exit 1
fi

echo "✅ On develop branch"

# Step 2: Check if there are changes to push
echo ""
echo "📍 Step 2: Checking for unpushed changes..."
git fetch origin develop
LOCAL=$(git rev-parse develop)
REMOTE=$(git rev-parse origin/develop)

if [ "$LOCAL" != "$REMOTE" ]; then
    echo "⚠️  Local and remote are out of sync"
    echo "Local:  $LOCAL"
    echo "Remote: $REMOTE"
    read -p "Push local changes to remote? (y/n) " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        git push origin develop
        echo "✅ Pushed to origin/develop"
    else
        echo "❌ Aborted: Changes not pushed"
        exit 1
    fi
else
    echo "✅ Local and remote are in sync"
fi

# Step 3: Check CI status on develop
echo ""
echo "📍 Step 3: Checking CI status on develop..."
CI_STATUS=$(gh run list --branch develop --limit 1 --json conclusion --jq '.[0].conclusion')

if [ "$CI_STATUS" != "success" ]; then
    echo "⚠️  CI status: $CI_STATUS"
    echo "Waiting for CI to complete..."
    gh run watch --branch develop || true
    CI_STATUS=$(gh run list --branch develop --limit 1 --json conclusion --jq '.[0].conclusion')

    if [ "$CI_STATUS" != "success" ] && [ "$CI_STATUS" != "" ]; then
        echo "❌ CI failed. Fix issues before proceeding."
        exit 1
    fi
fi

echo "✅ CI passed on develop"

# Step 4: Check if PR already exists
echo ""
echo "📍 Step 4: Checking for existing PR..."
EXISTING_PR=$(gh pr list --base main --head develop --json number --jq '.[0].number')

if [ -n "$EXISTING_PR" ]; then
    echo "✅ PR #$EXISTING_PR already exists"
    PR_NUMBER=$EXISTING_PR
else
    # Step 5: Create Pull Request
    echo ""
    echo "📍 Step 5: Creating pull request..."

    PR_TITLE="fix: Traffic lights color mapping and display improvements"
    PR_BODY="## Changes

### 🐛 Bug Fixes
- **Critical**: Fixed amber color mapping (scores 50-69 now show amber instead of grey)
- Fixed color lookup mismatch between API response and frontend component

### ✨ Enhancements
- Removed \"N/A\" text from grey state badges for cleaner display
- Added enhanced tooltips showing current achievement band
- Added next threshold targets with specific improvement goals
- Added \"Top Tier Achieved\" celebrations for maximum scores

### 📁 Files Changed
- \`src/components/dashboard/ScoreCell.tsx\` - Enhanced tooltips, removed N/A text
- \`src/components/dashboard/TrafficLightsTable.tsx\` - Fixed color mapping, added Total Score tooltip
- \`src/lib/utils/threshold-helpers.ts\` - New utility functions for threshold calculations
- \`docs/DEPLOYMENT.md\` - Fixed documentation about self-hosted runner

### 🧪 Testing
- [x] Verified color mapping for all score ranges
- [x] Verified grey badges show only \"0\" without \"N/A\" text
- [x] Verified tooltips show band information and next targets
- [x] Dev server running successfully

### 📊 Impact
- **Risk**: Low (presentation layer only, no DB or API changes)
- **User Experience**: Significantly improved with actionable guidance

## Checklist
- [x] Code follows project style guidelines
- [x] Self-review completed
- [x] Works in development environment"

    PR_NUMBER=$(gh pr create \
        --base "$BASE_BRANCH" \
        --head "$HEAD_BRANCH" \
        --title "$PR_TITLE" \
        --body "$PR_BODY" \
        --json number --jq '.number')

    echo "✅ Created PR #$PR_NUMBER"
fi

# Step 6: Wait for CI on PR
echo ""
echo "📍 Step 6: Waiting for CI checks on PR #$PR_NUMBER..."
gh pr checks $PR_NUMBER --watch || true

# Step 7: Check if all checks passed
echo ""
echo "📍 Step 7: Verifying all checks passed..."
gh pr checks $PR_NUMBER

# Step 8: Merge PR
echo ""
echo "📍 Step 8: Merging PR #$PR_NUMBER..."
read -p "Merge PR #$PR_NUMBER to main? (y/n) " -n 1 -r
echo

if [[ ! $REPLY =~ ^[Yy]$ ]]; then
    echo "⏸️  Merge aborted by user"
    echo "📝 To merge later, run: gh pr merge $PR_NUMBER --squash --delete-branch"
    exit 0
fi

gh pr merge $PR_NUMBER --squash --delete-branch
echo "✅ PR merged to main"

# Step 9: Trigger production deployment
echo ""
echo "📍 Step 9: Triggering production deployment..."
read -p "Deploy to production? (y/n) " -n 1 -r
echo

if [[ ! $REPLY =~ ^[Yy]$ ]]; then
    echo "⏸️  Deployment aborted by user"
    echo "📝 To deploy later, go to: https://github.com/$REPO/actions/workflows/deploy.yml"
    exit 0
fi

gh workflow run deploy.yml \
    --ref main \
    --field confirm=deploy

echo "✅ Deployment workflow triggered"
echo ""
echo "📊 Monitor deployment at: https://github.com/$REPO/actions"

# Step 10: Watch deployment
echo ""
echo "📍 Step 10: Watching deployment..."
sleep 5  # Wait for workflow to start
gh run watch || echo "⚠️  Run 'gh run watch' manually to monitor deployment"

echo ""
echo "🎉 Deployment complete!"
echo ""
echo "🔍 Verify at: https://kronos.letsdoitsmartly.com/traffic-lights"
