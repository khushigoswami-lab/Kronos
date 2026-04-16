import { Prisma, RoleFrequency, SlideType, SlideDisplayMode } from "@prisma/client";
import { SLIDE_CATALOG } from "./ppt-slides";

type DisplayMode = "ROLE_TITLE" | "COMPANY_INFO" | "MEMBER_NAME";

interface DefaultRole {
  name: string;
  slug: string;
  allowMultiple: boolean;
  frequency: RoleFrequency;
  displayMode: DisplayMode; // Smart default for this role's slide subtitle
  slideMappings: { slideTemplateKey: string; slideId: string; displayOrder: number }[];
}

/** Leadership roles show their role title on slides; everyone else shows company info */
const LEADERSHIP_SLUGS = new Set(["president", "vice-president", "secretary-treasurer", "lvh"]);

const DEFAULT_ROLES: DefaultRole[] = [
  {
    name: "President", slug: "president", allowMultiple: false, frequency: "TENURE", displayMode: "ROLE_TITLE",
    slideMappings: [
      { slideTemplateKey: "single_person", slideId: "slide_04_president_announcement_1", displayOrder: 1 },
      { slideTemplateKey: "single_person", slideId: "slide_10_president_announcement_2", displayOrder: 2 },
      { slideTemplateKey: "single_person", slideId: "slide_16_president_announcement_3", displayOrder: 3 },
      { slideTemplateKey: "single_person", slideId: "slide_24_president_announcement_4", displayOrder: 4 },
      { slideTemplateKey: "single_person", slideId: "slide_27_president_announcement_5", displayOrder: 5 },
      { slideTemplateKey: "single_person", slideId: "slide_36_president_announcement_6", displayOrder: 6 },
      { slideTemplateKey: "single_person", slideId: "slide_38_president_announcement_7", displayOrder: 7 },
      { slideTemplateKey: "single_person", slideId: "slide_41_president_announcement_8", displayOrder: 8 },
      { slideTemplateKey: "single_person", slideId: "slide_48_president_announcement_9", displayOrder: 9 },
      { slideTemplateKey: "single_person", slideId: "slide_64_president_announcement_10", displayOrder: 10 },
      { slideTemplateKey: "single_person", slideId: "slide_68_president_announcement_11", displayOrder: 11 },
      { slideTemplateKey: "single_person", slideId: "slide_75_president_announcement_12", displayOrder: 12 },
      { slideTemplateKey: "single_person", slideId: "slide_91_president_announcement_13", displayOrder: 13 },
    ],
  },
  {
    name: "Vice President", slug: "vice-president", allowMultiple: false, frequency: "TENURE", displayMode: "ROLE_TITLE",
    slideMappings: [{ slideTemplateKey: "side_by_side", slideId: "slide_11_leadership_team", displayOrder: 1 }],
  },
  {
    name: "Secretary / Treasurer", slug: "secretary-treasurer", allowMultiple: false, frequency: "TENURE", displayMode: "ROLE_TITLE",
    slideMappings: [
      { slideTemplateKey: "side_by_side", slideId: "slide_13_leadership_team_2", displayOrder: 1 },
      { slideTemplateKey: "single_person", slideId: "slide_81_st_announcement", displayOrder: 2 },
    ],
  },
  {
    name: "LVH", slug: "lvh", allowMultiple: true, frequency: "WEEKLY", displayMode: "ROLE_TITLE",
    slideMappings: [{ slideTemplateKey: "single_person", slideId: "slide_14_visitor_host_lead", displayOrder: 1 }],
  },
  {
    name: "Visitor Host", slug: "visitor-host", allowMultiple: true, frequency: "WEEKLY", displayMode: "COMPANY_INFO",
    slideMappings: [{ slideTemplateKey: "grid", slideId: "slide_15_visitor_host_members", displayOrder: 1 }],
  },
  {
    name: "Membership Committee", slug: "membership-committee", allowMultiple: true, frequency: "MONTHLY", displayMode: "COMPANY_INFO",
    slideMappings: [{ slideTemplateKey: "committee", slideId: "slide_12_membership_committee", displayOrder: 1 }],
  },
  {
    name: "Extended LT", slug: "extended-lt", allowMultiple: true, frequency: "TENURE", displayMode: "COMPANY_INFO",
    slideMappings: [{ slideTemplateKey: "grid", slideId: "slide_17_extended_lt", displayOrder: 1 }],
  },
  {
    name: "Mentor Coordinator", slug: "mentor-coordinator", allowMultiple: false, frequency: "TENURE", displayMode: "COMPANY_INFO",
    slideMappings: [{ slideTemplateKey: "single_person", slideId: "slide_22_mentor_coordinator", displayOrder: 1 }],
  },
  {
    name: "Mentor", slug: "mentor", allowMultiple: true, frequency: "TENURE", displayMode: "COMPANY_INFO",
    slideMappings: [{ slideTemplateKey: "grid", slideId: "slide_23_mentors", displayOrder: 1 }],
  },
];

// Works with both PrismaClient and transaction client
type PrismaTransactionClient = Prisma.TransactionClient;

export async function seedDefaultRoles(prisma: PrismaTransactionClient, chapterId: string) {
  for (let i = 0; i < DEFAULT_ROLES.length; i++) {
    const role = DEFAULT_ROLES[i];
    const created = await prisma.roleDefinition.create({
      data: {
        chapterId,
        name: role.name,
        slug: role.slug,
        allowMultiple: role.allowMultiple,
        frequency: role.frequency,
        displayOrder: i + 1,
      },
    });

    if (role.slideMappings.length > 0) {
      await prisma.roleSlideMapping.createMany({
        data: role.slideMappings.map((m) => ({
          roleDefinitionId: created.id,
          ...m,
          displayMode: role.displayMode as SlideDisplayMode,
        })),
      });
    }
  }
}

/**
 * Seed default slides from SLIDE_CATALOG into SlideDefinition for a chapter.
 * On first run: creates all slides.
 * On subsequent runs: adds any NEW slides from catalog that don't exist yet (appended at end).
 * Never removes or modifies existing slides (preserves chapter customization).
 */
export async function seedDefaultSlides(prisma: PrismaTransactionClient, chapterId: string) {
  const existing = await prisma.slideDefinition.findMany({
    where: { chapterId },
    select: { slideKey: true, displayOrder: true },
  });

  if (existing.length === 0) {
    // First time: create all slides
    await prisma.slideDefinition.createMany({
      data: SLIDE_CATALOG.map((slide, index) => ({
        chapterId,
        slideKey: slide.id,
        label: slide.label,
        slideType: slide.type as SlideType,
        section: slide.section,
        templateKey: slide.templateKey,
        displayOrder: index + 1,
        isEnabled: true,
        isCustom: false,
        config: {},
      })),
    });
    return;
  }

  // Sync: add any new slides that aren't in the chapter yet
  const existingKeys = new Set(existing.map((s) => s.slideKey));
  const maxOrder = Math.max(...existing.map((s) => s.displayOrder), 0);
  const newSlides = SLIDE_CATALOG.filter((s) => !existingKeys.has(s.id));

  if (newSlides.length > 0) {
    await prisma.slideDefinition.createMany({
      data: newSlides.map((slide, index) => ({
        chapterId,
        slideKey: slide.id,
        label: slide.label,
        slideType: slide.type as SlideType,
        section: slide.section,
        templateKey: slide.templateKey,
        displayOrder: maxOrder + index + 1,
        isEnabled: false, // New slides start disabled — chapter opts in
        isCustom: false,
        config: {},
      })),
    });
  }
}
