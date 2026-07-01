// One-time seed script: creates sample ProfileSubmission records
// Run with: node seed-profile-submissions.js
// Safe to delete after use.

const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const ADMIN_USER_ID = "e1d93c08-35cb-4b9b-b8bd-9742616ec055";

// profile_id, memberId, company (from DB query)
const profiles = [
  { profileId: "ef2c1f60-d0b7-4a6e-a0de-8615a065bde6", memberId: "63b76177-a39c-4b16-83d8-f61d39ccd7ea", company: "SattvaRig The Physio Clinic" },
  { profileId: "64f8f441-d7de-4cb7-a30e-2c5b277761db", memberId: "a96bd237-6645-4fe9-add2-4c7dfacc72e8", company: "Mifa Systems" },
  { profileId: "0ce03231-b6e8-4c08-9234-8aeb4a8fc8f9", memberId: "213bd798-3d4a-4e25-a149-1e717fced2ce", company: "Divine Projects & The Divine Studio" },
  { profileId: "804548af-5963-4f69-a43e-7afc6f9dcf67", memberId: "d26e8299-9138-4704-8475-39465dd72710", company: "AlignDL" },
  { profileId: "6f890d80-1a8c-4729-b130-c47fac8f5979", memberId: "48742bc2-8ff1-4603-900b-bc2b33d08d7f", company: "Satva Gold Limited" },
  { profileId: "72ba6b28-33a4-40b6-85b2-0c61cc68d93f", memberId: "01b53d26-9c20-4f1c-9160-1f4a687c9f4f", company: "Motionworks" },
];

const submissions = [
  {
    ...profiles[0],
    status: "PENDING",
    submittedAt: new Date(Date.now() - 1 * 60 * 60 * 1000), // 1 hour ago
    submittedData: {
      companyName: "SattvaRig Physiotherapy & Wellness Clinic",
      phoneNumber: "+91 98765 43210",
      businessDescription: "SattvaRig is a leading physiotherapy clinic offering evidence-based rehabilitation for musculoskeletal conditions, sports injuries, and post-surgical recovery. We use advanced techniques including dry needling, manual therapy, and exercise rehabilitation.",
      specificAsk: "Looking for referrals from orthopaedic surgeons and sports coaches",
      generalAsk: "Any professional who knows someone recovering from an injury or surgery",
      specificGive: "I can offer free posture assessment sessions for BNI members",
      officeAddressLine1: "Unit 4, First Floor, Swastik Society",
      officeAddressLine2: "Near Navrangpura Post Office",
      officeArea: "Navrangpura",
      officeCity: "Ahmedabad",
      officeState: "Gujarat",
      officeCountry: "India",
    },
  },
  {
    ...profiles[1],
    status: "PENDING",
    submittedAt: new Date(Date.now() - 3 * 60 * 60 * 1000), // 3 hours ago
    submittedData: {
      companyName: "MIFA Systems Pvt. Ltd.",
      email: "info@mifasystems.com",
      presentingCategory: "CCTV & Surveillance, Access Control, Fire Alarm Systems",
      productsServices: "CCTV Installation\nAccess Control Systems\nFire Detection & Alarm\nVideo Door Phones\nHome Automation\nIT Networking",
      businessDescription: "MIFA Systems provides comprehensive electronic security solutions for residential, commercial, and industrial clients across Gujarat. 15+ years of experience in security systems integration.",
      bniCategory: "Security > Electronic Security > CCTV & Surveillance",
    },
  },
  {
    ...profiles[2],
    status: "PENDING",
    submittedAt: new Date(Date.now() - 6 * 60 * 60 * 1000), // 6 hours ago
    submittedData: {
      companyName: "Divine Projects & The Divine Studio",
      phoneNumber: "+91 99090 12345",
      businessDescription: "We are a full-service real estate developer and interior design studio. Divine Projects handles residential and commercial construction while The Divine Studio handles bespoke interior design projects.",
      officeAddressLine1: "Shop No. 12, Paras Arcade",
      officeAddressLine2: "Opposite Honest Restaurant",
      officeArea: "Satellite",
      officeCity: "Ahmedabad",
      officeState: "Gujarat",
      officeCountry: "India",
      specificAsk: "Looking for referrals to anyone building or renovating their home or office",
      generalAsk: "Architects, civil contractors, and real estate agents",
    },
  },
  {
    ...profiles[3],
    status: "APPROVED",
    submittedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000), // 2 days ago
    reviewedAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000), // 1 day ago
    reviewedBy: ADMIN_USER_ID,
    reviewNote: "All information verified and updated.",
    submittedData: {
      companyName: "AlignDL Solutions Pvt. Ltd.",
      email: "contact@aligndl.com",
      phoneNumber: "+91 97270 55555",
      businessDescription: "AlignDL provides digital marketing, lead generation, and brand strategy services for SMEs across India. We specialize in performance marketing on Google and Meta platforms.",
      presentingCategory: "Digital Marketing, SEO, Lead Generation",
      productsServices: "Google Ads Management\nMeta Ads\nSEO & Content Marketing\nWebsite Design\nBrand Strategy",
      specificAsk: "Referrals to business owners spending ₹50,000+ per month on marketing",
      specificGive: "Free 30-minute digital marketing audit for any BNI member",
    },
  },
  {
    ...profiles[4],
    status: "REJECTED",
    submittedAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000), // 5 days ago
    reviewedAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000), // 4 days ago
    reviewedBy: ADMIN_USER_ID,
    rejectReason: "Company name and category in submission do not match BNI Connect records. Please verify your details with the BNI Connect portal and resubmit with the correct information.",
    submittedData: {
      companyName: "Satva Gold & Diamond Jewellers",
      bniCategory: "Jewellery > Gold & Diamond > Retail Jewellers",
      presentingCategory: "Gold Jewellery, Diamond Jewellery, Custom Jewellery",
      businessDescription: "Satva Gold Limited is a heritage jewellery brand with 3 showrooms across Ahmedabad. We specialize in bridal jewellery, custom-designed pieces, and investment-grade gold coins.",
    },
  },
  {
    ...profiles[5],
    status: "PENDING",
    submittedAt: new Date(Date.now() - 30 * 60 * 1000), // 30 minutes ago
    submittedData: {
      companyName: "Motionworks Animation Studio",
      email: "hello@motionworks.in",
      phoneNumber: "+91 99243 77890",
      businessDescription: "Motionworks is a creative animation and video production studio. We produce explainer videos, product demos, corporate films, and social media content for brands across India.",
      presentingCategory: "Animation, Video Production, Motion Graphics",
      productsServices: "2D & 3D Animation\nExplainer Videos\nProduct Demo Videos\nCorporate Films\nSocial Media Reels\nUI/UX Motion Design",
      specificAsk: "Looking for referrals to startups and mid-size companies needing video content",
      generalAsk: "Marketing managers, brand managers, and startup founders",
      specificGive: "Free 60-second explainer video script review for BNI members",
    },
  },
];

async function main() {
  console.log("Seeding ProfileSubmission records...");

  for (const s of submissions) {
    const data = {
      memberProfileId: s.profileId,
      memberId: s.memberId,
      submittedData: s.submittedData,
      status: s.status,
      submittedAt: s.submittedAt,
    };
    if (s.reviewedAt) data.reviewedAt = s.reviewedAt;
    if (s.reviewedBy) data.reviewedBy = s.reviewedBy;
    if (s.reviewNote) data.reviewNote = s.reviewNote;
    if (s.rejectReason) data.rejectReason = s.rejectReason;

    const created = await prisma.profileSubmission.create({ data });
    console.log(`  Created [${s.status}] ${s.company} → ${created.id}`);
  }

  console.log("Done.");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
