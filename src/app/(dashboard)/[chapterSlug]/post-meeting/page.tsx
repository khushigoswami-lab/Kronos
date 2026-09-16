import { redirect } from "next/navigation";

export default async function PostMeetingPage({
  params,
}: {
  params: Promise<{ chapterSlug: string }>;
}) {
  const { chapterSlug } = await params;
  redirect(`/${chapterSlug}/attendance`);
}
