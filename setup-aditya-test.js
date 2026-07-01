const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  const member = await prisma.member.findFirst({
    where: { status: "ACTIVE", profile: { isNot: null } },
    include: { profile: true },
  });

  if (!member || !member.profile) {
    console.log("No active member with a profile found");
    return;
  }

  console.log(`Using member: ${member.firstName} ${member.lastName} (${member.id})`);

  const existing = await prisma.profileSubmission.findFirst({
    where: { memberId: member.id, status: "PENDING" },
  });
  if (existing) {
    console.log(`Deleting existing PENDING submission: ${existing.id}`);
    await prisma.profileSubmission.delete({ where: { id: existing.id } });
  }

  const submission = await prisma.profileSubmission.create({
    data: {
      memberProfileId: member.profile.id,
      memberId: member.id,
      submittedData: {
        memberPhotoUrl: "/uploads/profile/9088604d-53d6-43fa-8e05-0b2b804d5a15.jpg",
        productServiceVideo: "/uploads/profile/aditya-dubey-video.mp4",
      },
      status: "PENDING",
      submittedAt: new Date(),
    },
  });

  console.log(`Created PENDING submission: ${submission.id}`);
  console.log(`Member: ${member.firstName} ${member.lastName}`);
  console.log("Go to Profile Reviews, find this member, and approve it.");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
