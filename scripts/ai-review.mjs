#!/usr/bin/env node
/**
 * AI Code Review via Claude Sonnet
 *
 * Runs as a CI job on MR pipelines. Reads the MR diff via GitLab API,
 * sends it to Claude Sonnet for analysis, and posts review comments
 * directly on the MR. Advisory only — never blocks the pipeline.
 *
 * Required env vars (provided by GitLab CI):
 *   CI_API_V4_URL         — GitLab API base URL
 *   CI_PROJECT_ID         — Project ID
 *   CI_MERGE_REQUEST_IID  — MR internal ID
 *
 * Required CI/CD variables:
 *   GITLAB_REVIEW_TOKEN   — PAT with api scope
 *   ANTHROPIC_API_KEY     — Anthropic API key for Claude Sonnet
 */

import Anthropic from "@anthropic-ai/sdk";

const GITLAB_URL = process.env.CI_API_V4_URL;
const PROJECT_ID = process.env.CI_PROJECT_ID;
const MR_IID = process.env.CI_MERGE_REQUEST_IID;
const GITLAB_TOKEN = process.env.GITLAB_REVIEW_TOKEN;
const MAX_DIFF_LINES = 1500;
const CONFIDENCE_THRESHOLD = 80;

// Files to skip in review
const SKIP_PATTERNS = [
  /\.(lock|svg|png|jpg|jpeg|gif|ico|woff2?|ttf|eot)$/,
  /^node_modules\//,
  /^\.next\//,
  /package-lock\.json$/,
];

function shouldSkipFile(path) {
  return SKIP_PATTERNS.some((pattern) => pattern.test(path));
}

async function gitlabAPI(endpoint, options = {}) {
  const url = `${GITLAB_URL}/projects/${PROJECT_ID}${endpoint}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      "PRIVATE-TOKEN": GITLAB_TOKEN,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });
  if (!res.ok) {
    throw new Error(`GitLab API ${res.status}: ${await res.text()}`);
  }
  return res.json();
}

async function fetchMRChanges() {
  return gitlabAPI(`/merge_requests/${MR_IID}/changes`);
}

async function fetchMRDetails() {
  return gitlabAPI(`/merge_requests/${MR_IID}`);
}

async function fetchExistingDiscussions() {
  return gitlabAPI(`/merge_requests/${MR_IID}/discussions`);
}

async function postMRNote(body) {
  await gitlabAPI(`/merge_requests/${MR_IID}/notes`, {
    method: "POST",
    body: JSON.stringify({ body }),
  });
}

async function postDiffDiscussion(mr, filePath, newLine, body) {
  try {
    await gitlabAPI(`/merge_requests/${MR_IID}/discussions`, {
      method: "POST",
      body: JSON.stringify({
        body,
        position: {
          position_type: "text",
          base_sha: mr.diff_refs.base_sha,
          head_sha: mr.diff_refs.head_sha,
          start_sha: mr.diff_refs.start_sha,
          new_path: filePath,
          new_line: newLine,
        },
      }),
    });
  } catch {
    // If inline comment fails (line not in diff context), fall back to regular note
    await postMRNote(`${body}\n\n📁 File: \`${filePath}:${newLine}\``);
  }
}

async function reviewWithClaude(changes) {
  const client = new Anthropic();

  const diffText = changes
    .map((c) => `--- ${c.old_path}\n+++ ${c.new_path}\n${c.diff}`)
    .join("\n\n");

  const response = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 4096,
    messages: [
      {
        role: "user",
        content: `You are a senior code reviewer. Review this merge request diff for a Next.js + TypeScript + Prisma application.

For each issue found, respond with a JSON array of objects with this structure:
[
  {
    "file": "path/to/file",
    "line": <line_number_in_new_file>,
    "severity": "bug" | "security" | "quality",
    "confidence": <0-100>,
    "message": "Clear, actionable description of the issue and suggested fix"
  }
]

Rules:
- Only report issues you are confident about (confidence >= ${CONFIDENCE_THRESHOLD})
- Focus on: bugs, logic errors, security vulnerabilities, missing null/error handling, race conditions
- Do NOT flag: formatting, import order, missing comments, minor style preferences, naming conventions
- Be specific — reference variable names, function names, exact problems
- Keep messages concise — 2-3 sentences max per issue
- If no issues found, return an empty array: []

Diff:
${diffText}`,
      },
    ],
  });

  const text = response.content[0].text;
  const jsonMatch = text.match(/\[[\s\S]*\]/);
  return jsonMatch ? JSON.parse(jsonMatch[0]) : [];
}

async function main() {
  // Validate environment
  if (!MR_IID) {
    console.log("Not an MR pipeline, skipping AI review.");
    process.exit(0);
  }

  if (!GITLAB_TOKEN) {
    console.error("GITLAB_REVIEW_TOKEN not set, skipping AI review.");
    process.exit(0);
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    console.error("ANTHROPIC_API_KEY not set, skipping AI review.");
    process.exit(0);
  }

  // 1. Fetch MR changes
  console.log(`Fetching MR !${MR_IID} changes...`);
  const mrData = await fetchMRChanges();
  const changes = (mrData.changes || []).filter(
    (c) => c.diff && !shouldSkipFile(c.new_path)
  );

  if (changes.length === 0) {
    console.log("No reviewable files changed, skipping.");
    process.exit(0);
  }

  // 2. Check diff size
  const totalLines = changes.reduce(
    (sum, c) => sum + (c.diff?.split("\n").length || 0),
    0
  );

  if (totalLines > MAX_DIFF_LINES) {
    console.log(
      `Diff too large (${totalLines} lines, limit ${MAX_DIFF_LINES}). Posting note.`
    );
    await postMRNote(
      `🤖 **AI Review:** MR diff is too large for automated review (${totalLines} lines, limit ${MAX_DIFF_LINES}). Please request a manual review.`
    );
    process.exit(0);
  }

  // 3. Review with Claude Sonnet
  console.log(
    `Reviewing ${changes.length} file(s) (${totalLines} diff lines)...`
  );
  const issues = await reviewWithClaude(changes);
  const filtered = issues.filter((i) => i.confidence >= CONFIDENCE_THRESHOLD);

  console.log(
    `Claude found ${issues.length} issue(s), ${filtered.length} above confidence threshold.`
  );

  // 4. Deduplicate against existing discussions
  const existing = await fetchExistingDiscussions();
  const existingTexts = existing
    .flatMap((d) => d.notes || [])
    .map((n) => n.body)
    .join("\n");

  const newIssues = filtered.filter(
    (i) => !existingTexts.includes(i.message.substring(0, 50))
  );

  if (newIssues.length < filtered.length) {
    console.log(
      `Skipped ${filtered.length - newIssues.length} duplicate comment(s).`
    );
  }

  // 5. Post inline comments
  if (newIssues.length > 0) {
    const mr = await fetchMRDetails();

    for (const issue of newIssues) {
      const prefix = { bug: "🐛", security: "🔒", quality: "⚠️" }[
        issue.severity
      ] || "💡";
      const body = `${prefix} **AI Review** (${issue.severity}, confidence: ${issue.confidence}%)\n\n${issue.message}`;

      await postDiffDiscussion(mr, issue.file, issue.line, body);
      console.log(
        `  Posted: [${issue.severity}] ${issue.file}:${issue.line}`
      );
    }
  }

  // 6. Post summary
  const summary =
    newIssues.length > 0
      ? `🤖 **AI Review Complete:** ${changes.length} file(s) reviewed, ${newIssues.length} issue(s) found. All comments are advisory.`
      : `🤖 **AI Review Complete:** ${changes.length} file(s) reviewed, no issues found. ✅`;

  await postMRNote(summary);
  console.log(summary);
}

main().catch((err) => {
  console.error("AI Review failed:", err.message);
  // Never block the pipeline — exit 0 even on errors
  process.exit(0);
});
