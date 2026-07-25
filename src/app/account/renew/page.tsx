import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { RenewButton } from "./RenewButton";

export default async function RenewPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }
  if (!session.user.chapterId) {
    redirect("/traffic-lights");
  }

  const chapter = await prisma.chapter.findUnique({
    where: { id: session.user.chapterId },
    select: { name: true, renewalPaymentFailedAt: true },
  });

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md space-y-4 rounded-lg border border-border bg-card p-8 text-center">
        <h1 className="text-xl font-bold text-foreground">Subscription overdue</h1>
        <p className="text-muted-foreground">
          {chapter?.name ?? "Your chapter"}&apos;s subscription renewal is overdue and the grace
          period has ended. Renew now to restore access.
        </p>
        <RenewButton chapterId={session.user.chapterId} />
      </div>
    </div>
  );
}
