import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { checkChapterSeatLimit } from "@/lib/seat-limit";
import { SeatLimitPaymentGate } from "@/components/account/SeatLimitPaymentGate";

export const metadata: Metadata = {
  title: "Member Limit Exceeded | Chapter Management",
  description: "Upgrade your chapter plan to restore full access.",
};

export default async function SeatLimitPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }
  if (!session.user.chapterId || session.user.role === "SUPER_ADMIN") {
    redirect("/traffic-lights");
  }

  const status = await checkChapterSeatLimit(session.user.chapterId);
  if (!status.seatLimitExceeded) {
    redirect("/traffic-lights");
  }

  return <SeatLimitPaymentGate status={status} />;
}
