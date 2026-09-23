#!/usr/bin/env node
/**
 * One-off codemod: replace strict session.chapterId checks with userCanAccessChapter
 * so supporting-chapter admins can use /{slug}/... routes for Poseidon etc.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const apiDir = path.join(root, "src/app/api/chapters");

const importLine =
  'import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";';

function patchFile(filePath) {
  let src = fs.readFileSync(filePath, "utf8");
  if (!src.includes("session.user.chapterId !== chapterId") &&
      !src.includes("user.chapterId !== chapterId")) {
    return false;
  }

  if (!src.includes("userMayAccessChapterRoute")) {
    const authImport = src.match(/^import .+ from "@\/lib\/auth";$/m);
    if (authImport) {
      src = src.replace(authImport[0], `${authImport[0]}\n${importLine}`);
    } else {
      src = `${importLine}\n${src}`;
    }
  }

  src = src.replace(
    /if\s*\(\s*session\.user\.role === "CHAPTER_ADMIN"\s*&&\s*session\.user\.chapterId !== chapterId\s*\)\s*\{[\s\S]*?return NextResponse\.json\(\{ error: "Forbidden" \}, \{ status: 403 \}\);\s*\}/g,
    `if (
      session.user.role === "CHAPTER_ADMIN" &&
      !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }`,
  );

  src = src.replace(
    /if\s*\(\s*user\.role !== "SUPER_ADMIN"\s*&&\s*user\.chapterId !== chapterId\s*\)\s*\{[\s\S]*?return NextResponse\.json\(\{ error: "Access denied" \}, \{ status: 403 \}\);\s*\}/g,
    `if (
      user.role !== "SUPER_ADMIN" &&
      !(await userMayAccessChapterRoute(user, chapterId))
    ) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }`,
  );

  src = src.replace(
    /session\.user\.role !== "SUPER_ADMIN"\s*&&\s*session\.user\.chapterId !== chapterId/g,
    `session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))`,
  );

  src = src.replace(
    /session\.user\.role === "CHAPTER_ADMIN"\s*&&\s*session\.user\.chapterId !== chapterId/g,
    `session.user.role === "CHAPTER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))`,
  );

  src = src.replace(
    /user\.role === "CHAPTER_ADMIN"\s*&&\s*user\.chapterId !== chapterId/g,
    `user.role === "CHAPTER_ADMIN" && !(await userMayAccessChapterRoute(user, chapterId))`,
  );

  src = src.replace(
    /session\.user\.role === "CHAPTER_ADMIN"\s*&&\s*session\.user\.chapterId === chapterId/g,
    `(session.user.role === "CHAPTER_ADMIN" && (await userMayAccessChapterRoute(session.user, chapterId)))`,
  );

  fs.writeFileSync(filePath, src);
  return true;
}

function walk(dir) {
  let count = 0;
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) {
      count += walk(full);
    } else if (name === "route.ts") {
      if (patchFile(full)) {
        console.log("patched", path.relative(root, full));
        count++;
      }
    }
  }
  return count;
}

const n = walk(apiDir);
console.log(`patched ${n} route files`);
