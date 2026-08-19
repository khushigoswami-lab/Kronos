/**
 * Next meeting number is deterministic: one plus the count of
 * MeetingCompletion rows for the chapter. Completing a meeting is what
 * advances the counter; generating a PPT does not.
 */
export async function nextMeetingNumber(
  db: { meetingCompletion: { count: (args: { where: { chapterId: string } }) => Promise<number> } },
  chapterId: string,
): Promise<number> {
  const completed = await db.meetingCompletion.count({ where: { chapterId } });
  return completed + 1;
}
