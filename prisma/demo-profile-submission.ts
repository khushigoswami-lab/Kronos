/**
 * One-off demo: proves that a member's profile FORM SUBMISSION is saved to
 * the database immediately, before any admin approval. Exercises the real
 * generateOtp/hashOtp/verifyOtp functions from src/lib/otp.ts (not
 * reimplemented) and the same ProfileSubmission.create() call the real
 * POST /api/public/[token]/members/[memberId]/profile route makes — just
 * skipping the HTTP hop and the actual email delivery (which needs SMTP
 * creds this local environment doesn't have configured).
 *
 * Run: npx tsx prisma/demo-profile-submission.ts
 */
import { PrismaClient, Prisma } from "@prisma/client";
import { generateOtp, hashOtp } from "../src/lib/otp";

const prisma = new PrismaClient();

async function main() {
  const member = await prisma.member.findFirst({
    where: { email: "kinnari.soni@example.com" },
  });
  if (!member) {
    throw new Error("Test member not found — run prisma/seed-seating-test-members.ts first.");
  }
  console.log(`Simulating a real profile-form submission for ${member.firstName} ${member.lastName}\n`);

  // Step 1: what POST /api/public/[token]/otp/send does (minus the actual email send).
  const code = generateOtp();
  const otpRow = await prisma.profileOtp.create({
    data: {
      memberId: member.id,
      codeHash: hashOtp(code),
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      email: member.email,
    },
  });
  console.log(`1. OTP created and saved (id: ${otpRow.id}) — this is what a real "Send code" click does.`);

  // Step 2: what verifyOtp() does when the member types the code back in — real function, real DB check.
  const { verifyOtp } = await import("../src/lib/otp");
  const isValid = await verifyOtp(member.id, code);
  console.log(`2. OTP verified via the real verifyOtp() function: ${isValid}`);

  // Step 3: exactly what POST /api/public/[token]/members/[memberId]/profile does on submit.
  const submittedData = {
    displayFirstName: member.firstName,
    displayLastName: member.lastName,
    companyName: "Soni Interiors (Updated by member)",
    phoneNumber: "+91 9876543210",
    email: member.email,
    bniCategory: "Interior Design",
    presentingCategory: "Residential & Commercial Interior Design",
    businessDescription: "Updated business description, submitted by the member just now.",
  };

  const currentProfile =
    (await prisma.memberProfile.findUnique({ where: { memberId: member.id } })) ??
    (await prisma.memberProfile.create({ data: { memberId: member.id } }));

  const submission = await prisma.profileSubmission.create({
    data: {
      memberProfileId: currentProfile.id,
      memberId: member.id,
      submittedData: submittedData as unknown as Prisma.InputJsonValue,
      status: "PENDING",
    },
  });

  console.log(`3. ProfileSubmission saved to the database — id: ${submission.id}, status: ${submission.status}`);
  console.log(`\nThis row now exists in the database, permanently, before any admin has looked at it:`);
  console.log(JSON.stringify(submission, null, 2));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
