const COPY_SUFFIX_RE = /^(.+) \(Copy(?: [1-9]\d*)?\)$/;

function copyStem(name: string): string {
  return COPY_SUFFIX_RE.exec(name)?.[1] ?? name;
}

function copyName(stem: string, index: number): string {
  return index === 1 ? `${stem} (Copy)` : `${stem} (Copy ${index})`;
}

export function nextDuplicateLayoutName(
  existingNames: string[],
  sourceName: string,
): string {
  const stem = copyStem(sourceName);
  const existing = new Set(existingNames);

  for (let index = 1; ; index += 1) {
    const candidate = copyName(stem, index);
    if (!existing.has(candidate)) return candidate;
  }
}
