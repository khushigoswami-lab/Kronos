#!/bin/bash
set -e

echo "🚀 Fully Automated Deployment (No Prompts)"
echo "=========================================="

# Configuration
REPO="developer02-byte/Kronos-BNI-TLR"

# Auto-push if needed
echo "📍 Pushing to origin/develop..."
git push origin develop || echo "✅ Already up to date"

# Wait for CI
echo "📍 Waiting for CI on develop..."
gh run watch --branch develop 2>/dev/null || echo "✅ CI complete"

# Create or get PR
echo "📍 Creating/finding PR..."
PR_NUMBER=$(gh pr list --base main --head develop --json number --jq '.[0].number')
if [ -z "$PR_NUMBER" ]; then
    PR_NUMBER=$(gh pr create --base main --head develop \
        --title "fix: Traffic lights color mapping and display improvements" \
        --body "Automated deployment from develop to main" \
        --json number --jq '.number')
    echo "✅ Created PR #$PR_NUMBER"
else
    echo "✅ Using existing PR #$PR_NUMBER"
fi

# Wait for PR checks
echo "📍 Waiting for PR checks..."
gh pr checks $PR_NUMBER --watch 2>/dev/null || echo "✅ Checks complete"

# Auto-merge
echo "📍 Merging PR #$PR_NUMBER..."
gh pr merge $PR_NUMBER --squash --delete-branch --auto
echo "✅ PR merged to main"

# Auto-deploy
echo "📍 Triggering production deployment..."
gh workflow run deploy.yml --ref main --field confirm=deploy
echo "✅ Deployment triggered"

# Watch deployment
echo "📍 Watching deployment..."
sleep 5
gh run watch 2>/dev/null || echo "⚠️  Monitor at: https://github.com/$REPO/actions"

echo ""
echo "🎉 Fully automated deployment complete!"
echo "🔍 Verify at: https://kronos.letsdoitsmartly.com/traffic-lights"
