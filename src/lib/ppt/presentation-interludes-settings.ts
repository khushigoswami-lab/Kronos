import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { interludeAssetAvailable } from "@/lib/ppt/interlude-assets";
import {
  interludeRevision,
  isEligibleInterludeDefinition,
  readPresentationInterludes,
  type InterludeDefinition,
  type InterludeSource,
  type PresentationInterludes,
} from "@/lib/ppt/presentation-interludes";

type SettingsRecord = Record<string, unknown>;
type InterludeLane = "weekly" | "rnt";

type InterludeSettingsTransaction = {
  chapter: {
    findUnique(args: unknown): Promise<{ settings: unknown } | null>;
    update(args: unknown): Promise<{ settings: unknown }>;
  };
  slideDefinition: {
    findMany(args: unknown): Promise<InterludeDefinition[]>;
  };
};

type InterludeSettingsClient = {
  chapter: {
    findUnique(args: unknown): Promise<{ settings: unknown } | null>;
  };
  slideDefinition: {
    findMany(args: unknown): Promise<InterludeDefinition[]>;
  };
  $transaction<T>(
    fn: (tx: InterludeSettingsTransaction) => Promise<T>,
    options: { isolationLevel: Prisma.TransactionIsolationLevel },
  ): Promise<T>;
};

export const presentationInterludeDefinitionSelect = {
  id: true,
  slideKey: true,
  label: true,
  slideType: true,
  templateKey: true,
  isEnabled: true,
  isArchived: true,
  config: true,
} as const;

export type PresentationInterludeChoice = {
  source: InterludeSource;
  label: string;
  lanes: InterludeLane[];
};

export type PresentationInterludesSettings = {
  configuration: PresentationInterludes;
  revision: string;
};

export class PresentationInterludesSettingsError extends Error {
  constructor(readonly status: 400 | 404 | 409, message: string) {
    super(message);
  }
}

function asSettings(value: unknown): SettingsRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as SettingsRecord)
    : {};
}

function staticSlideIds(configuration: PresentationInterludes): string[] {
  const ids = new Set<string>();
  for (const source of [...(configuration.weekly ?? []), ...(configuration.rnt ?? [])]) {
    if (source.kind === "static_slide") ids.add(source.slideDefinitionId);
  }
  return [...ids];
}

function isLegacyDefault(configuration: PresentationInterludes): boolean {
  return configuration.weekly === undefined && configuration.rnt === undefined;
}

async function validateStaticSources(
  tx: InterludeSettingsTransaction,
  chapterId: string,
  configuration: PresentationInterludes,
): Promise<void> {
  const ids = staticSlideIds(configuration);
  if (ids.length === 0) return;

  const definitions = await tx.slideDefinition.findMany({
    where: { chapterId, id: { in: ids } },
    select: presentationInterludeDefinitionSelect,
  });
  const byId = new Map(definitions.map((definition) => [definition.id, definition]));

  for (const id of ids) {
    const definition = byId.get(id);
    if (!definition) {
      throw new PresentationInterludesSettingsError(404, "Static interlude slide not found");
    }
    if (!isEligibleInterludeDefinition(definition, undefined, interludeAssetAvailable)) {
      throw new PresentationInterludesSettingsError(
        400,
        "Static interlude slide must be an enabled, unarchived image or video with saved media",
      );
    }
  }
}

function serializationConflict(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034";
}

export async function getPresentationInterludesSettings(
  chapterId: string,
  client: Pick<InterludeSettingsClient, "chapter" | "slideDefinition"> = prisma,
): Promise<PresentationInterludesSettings & { choices: PresentationInterludeChoice[] }> {
  const chapter = await client.chapter.findUnique({
    where: { id: chapterId },
    select: { settings: true },
  });
  if (!chapter) throw new PresentationInterludesSettingsError(404, "Chapter not found");

  const definitions = await client.slideDefinition.findMany({
    where: {
      chapterId,
      slideType: "STATIC",
      isEnabled: true,
      isArchived: false,
      templateKey: { in: ["image_slide", "video"] },
    },
    select: presentationInterludeDefinitionSelect,
    orderBy: [{ displayOrder: "asc" }, { id: "asc" }],
  });
  const choices: PresentationInterludeChoice[] = [
    { source: { kind: "power_slots" }, label: "Power Slots", lanes: ["weekly"] },
    { source: { kind: "fastest_finger_first" }, label: "Fastest Finger First", lanes: ["rnt"] },
    ...definitions
      .filter((definition) => isEligibleInterludeDefinition(definition, undefined, interludeAssetAvailable))
      .map((definition) => ({
        source: { kind: "static_slide" as const, slideDefinitionId: definition.id },
        label: definition.label || definition.slideKey,
        lanes: ["weekly", "rnt"] as InterludeLane[],
      })),
  ];
  return {
    configuration: readPresentationInterludes(chapter.settings),
    revision: interludeRevision(chapter.settings),
    choices,
  };
}

export async function savePresentationInterludesWithRetry(
  chapterId: string,
  configuration: PresentationInterludes,
  ifMatch: string,
  client: InterludeSettingsClient = prisma,
  maxAttempts = 3,
): Promise<PresentationInterludesSettings> {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await client.$transaction(async (tx) => {
        const chapter = await tx.chapter.findUnique({
          where: { id: chapterId },
          select: { settings: true },
        });
        if (!chapter) throw new PresentationInterludesSettingsError(404, "Chapter not found");
        if (interludeRevision(chapter.settings) !== ifMatch) {
          throw new PresentationInterludesSettingsError(
            409,
            "Presentation interludes changed before they could be saved. Refresh and try again.",
          );
        }

        await validateStaticSources(tx, chapterId, configuration);

        const settings = { ...asSettings(chapter.settings) };
        if (isLegacyDefault(configuration)) {
          delete settings.presentationInterludes;
        } else {
          settings.presentationInterludes = configuration;
        }
        const updated = await tx.chapter.update({
          where: { id: chapterId },
          data: { settings: settings as Prisma.InputJsonValue },
          select: { settings: true },
        });
        return {
          configuration: readPresentationInterludes(updated.settings),
          revision: interludeRevision(updated.settings),
        };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (!serializationConflict(error) || attempt === maxAttempts - 1) throw error;
    }
  }
  throw new Error("Presentation interlude save exhausted without a transaction result");
}
