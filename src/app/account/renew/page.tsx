import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { RenewButton } from "./RenewButton";
export default async function RenewPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!session.user.chapterId) redirect("/");
  const access = await authorizeChapterAction(session, session.user.chapterId, "billing.manage");
  if (!access.ok) return <p>Billing access is required.</p>;
  return <main className="mx-auto max-w-3xl space-y-4 p-8"><h1 className="text-xl font-semibold">Renew selected modules</h1><p>Review each module’s quoted dates and price. Existing paid periods are preserved; dates change after verified payment.</p><RenewButton chapterId={session.user.chapterId} /></main>;
}
