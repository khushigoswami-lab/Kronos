import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default function ProfileRootPage() {
  redirect("/profile/kronos1");
}

