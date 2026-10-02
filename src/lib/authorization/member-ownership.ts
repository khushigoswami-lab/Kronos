type MemberLookupClient = {
  member: {
    findMany: (args: {
      where: {
        id: { in: string[] };
        chapterId: string;
        status: "ACTIVE";
      };
      select: { id: true };
    }) => Promise<Array<{ id: string }>>;
  };
};

export class ChapterMemberNotFoundError extends Error {
  constructor() {
    super("Member not found");
    this.name = "ChapterMemberNotFoundError";
  }
}

/**
 * Confirms every supplied member is currently active in the selected chapter.
 * Call this inside the writer's transaction before creating/updating a
 * chapter-owned record that stores member ids.
 */
export async function hasActiveChapterMembers(
  client: MemberLookupClient,
  chapterId: string,
  memberIds: readonly string[],
): Promise<boolean> {
  const uniqueMemberIds = [...new Set(memberIds)];
  if (uniqueMemberIds.length === 0) return true;

  const members = await client.member.findMany({
    where: {
      id: { in: uniqueMemberIds },
      chapterId,
      status: "ACTIVE",
    },
    select: { id: true },
  });

  return members.length === uniqueMemberIds.length;
}

export async function requireActiveChapterMembers(
  client: MemberLookupClient,
  chapterId: string,
  memberIds: readonly string[],
): Promise<void> {
  if (!(await hasActiveChapterMembers(client, chapterId, memberIds))) {
    throw new ChapterMemberNotFoundError();
  }
}
