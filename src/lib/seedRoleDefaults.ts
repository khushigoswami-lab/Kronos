import { Prisma, RoleFrequency } from "@prisma/client";

interface DefaultRole {
  name: string;
  slug: string;
  allowMultiple: boolean;
  frequency: RoleFrequency;
  slideMappings: { slideTemplateKey: string; slideId: string; displayOrder: number }[];
}

const DEFAULT_ROLES: DefaultRole[] = [
  {
    name: "President", slug: "president", allowMultiple: false, frequency: "TENURE",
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
    name: "Vice President", slug: "vice-president", allowMultiple: false, frequency: "TENURE",
    slideMappings: [{ slideTemplateKey: "side_by_side", slideId: "slide_11_leadership_team", displayOrder: 1 }],
  },
  {
    name: "Secretary / Treasurer", slug: "secretary-treasurer", allowMultiple: false, frequency: "TENURE",
    slideMappings: [
      { slideTemplateKey: "side_by_side", slideId: "slide_13_leadership_team_2", displayOrder: 1 },
      { slideTemplateKey: "single_person", slideId: "slide_81_st_announcement", displayOrder: 2 },
    ],
  },
  {
    name: "LVH", slug: "lvh", allowMultiple: true, frequency: "WEEKLY",
    slideMappings: [{ slideTemplateKey: "single_person", slideId: "slide_14_visitor_host_lead", displayOrder: 1 }],
  },
  {
    name: "Visitor Host", slug: "visitor-host", allowMultiple: true, frequency: "WEEKLY",
    slideMappings: [{ slideTemplateKey: "grid", slideId: "slide_15_visitor_host_members", displayOrder: 1 }],
  },
  {
    name: "Membership Committee", slug: "membership-committee", allowMultiple: true, frequency: "MONTHLY",
    slideMappings: [{ slideTemplateKey: "committee", slideId: "slide_12_membership_committee", displayOrder: 1 }],
  },
  {
    name: "Extended LT", slug: "extended-lt", allowMultiple: true, frequency: "TENURE",
    slideMappings: [{ slideTemplateKey: "grid", slideId: "slide_17_extended_lt", displayOrder: 1 }],
  },
  {
    name: "Mentor Coordinator", slug: "mentor-coordinator", allowMultiple: false, frequency: "TENURE",
    slideMappings: [{ slideTemplateKey: "single_person", slideId: "slide_22_mentor_coordinator", displayOrder: 1 }],
  },
  {
    name: "Mentor", slug: "mentor", allowMultiple: true, frequency: "TENURE",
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
        })),
      });
    }
  }
}
