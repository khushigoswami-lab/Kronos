import { createHash } from "node:crypto";

import type { PptExternalAttachment } from "./types";

export interface FingerprintInput {
  chapterId: string;
  payload: unknown;
  attachments: PptExternalAttachment[];
  contractVersion?: number;
}

function canonicalize(value: unknown, ancestors: Set<object>): string {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return JSON.stringify(value);
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new TypeError("Non-finite number in PPT payload");
    }
    return JSON.stringify(value);
  }

  if (typeof value !== "object") {
    throw new TypeError(`Unsupported PPT payload value: ${typeof value}`);
  }

  if (ancestors.has(value)) {
    throw new TypeError("Cyclic PPT payload");
  }
  ancestors.add(value);

  try {
    if (Array.isArray(value)) {
      const items: string[] = [];
      for (let index = 0; index < value.length; index += 1) {
        items.push(canonicalize(value[index], ancestors));
      }
      return `[${items.join(",")}]`;
    }

    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      throw new TypeError("Non-plain object in PPT payload");
    }
    if (Object.getOwnPropertySymbols(value).length > 0) {
      throw new TypeError("Symbol key in PPT payload");
    }

    const record = value as Record<string, unknown>;
    const fields = Object.keys(record)
      .sort()
      .map(
        (key) =>
          `${JSON.stringify(key)}:${canonicalize(record[key], ancestors)}`,
      );
    return `{${fields.join(",")}}`;
  } finally {
    ancestors.delete(value);
  }
}

export function canonicalJson(value: unknown): string {
  return canonicalize(value, new Set());
}

export function createPptJobFingerprint(input: FingerprintInput): string {
  const attachments = [...input.attachments].sort((left, right) => {
    const leftIdentity = canonicalJson(left);
    const rightIdentity = canonicalJson(right);
    return leftIdentity < rightIdentity ? -1 : leftIdentity > rightIdentity ? 1 : 0;
  });

  return createHash("sha256")
    .update(
      canonicalJson({
        contractVersion: input.contractVersion ?? 1,
        chapterId: input.chapterId,
        payload: input.payload,
        attachments,
      }),
    )
    .digest("hex");
}
