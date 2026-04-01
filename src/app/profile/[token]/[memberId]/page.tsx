import { notFound } from "next/navigation";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { ProfileForm } from "./ProfileForm";
import { GooglePlacesScript } from "./GooglePlacesScript";

export default async function ProfileFormPage({
  params,
}: {
  params: Promise<{ token: string; memberId: string }>;
}) {
  const { token, memberId } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) notFound();

  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id, status: "ACTIVE" },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      company: true,
      category: true,
      email: true,
      joinDate: true,
    },
  });

  if (!member) notFound();

  const profile = await prisma.memberProfile.findUnique({
    where: { memberId },
  });

  const initialData = profile
    ? {
        displayFirstName: profile.displayFirstName,
        displayLastName: profile.displayLastName,
        companyName: member.company,
        phone: profile.phone ?? "",
        email: profile.email ?? "",
        bniCategory: profile.bniCategory ?? "",
        presentingCategory: profile.presentingCategory ?? "",
        joinDate: profile.joinDate?.toISOString().split("T")[0] ?? "",
        productsServices: profile.productsServices ?? "",
        businessDescription: profile.businessDescription ?? "",
        officeAddress: (profile.officeAddress as Record<string, string>) ?? {},
        photoUrl: profile.photoUrl ?? "",
        companyLogoUrl: profile.companyLogoUrl ?? "",
        videoUrl: profile.videoUrl ?? "",
        productPhotos: profile.productPhotos ?? [],
        dateOfBirth: profile.dateOfBirth?.toISOString().split("T")[0] ?? "",
        maritalStatus: (profile.maritalStatus as "MARRIED" | "UNMARRIED") ?? "",
        spouse: (profile.spouse as Record<string, string>) ?? {},
        children: (profile.children as Array<{ name: string; dob: string }>) ?? [],
        parents: (profile.parents as Record<string, string>) ?? {},
        residenceAddress:
          (profile.residenceAddress as Record<string, string>) ?? {},
      }
    : {
        displayFirstName: member.firstName,
        displayLastName: member.lastName,
        companyName: member.company,
        phone: "",
        email: member.email,
        bniCategory: "",
        presentingCategory: member.category,
        joinDate: member.joinDate?.toISOString().split("T")[0] ?? "",
        productsServices: "",
        businessDescription: "",
        officeAddress: {},
        photoUrl: "",
        companyLogoUrl: "",
        videoUrl: "",
        productPhotos: [] as string[],
        dateOfBirth: "",
        maritalStatus: "" as "" | "MARRIED" | "UNMARRIED",
        spouse: {},
        children: [] as Array<{ name: string; dob: string }>,
        parents: {},
        residenceAddress: {},
      };

  return (
    <>
      <GooglePlacesScript />
      <ProfileForm
        token={token}
        memberId={memberId}
        memberName={`${member.firstName} ${member.lastName}`.trim()}
        chapterName={chapter.name}
        memberEmail={member.email}
        initialData={initialData}
      />
    </>
  );
}
