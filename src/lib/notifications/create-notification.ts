export interface CreateNotificationInput {
  chapterId: string;
  userId?: string | null;
  title: string;
  body: string;
}

export async function createNotification(
  db: {
    notification: {
      create: (args: {
        data: {
          chapterId: string;
          userId: string | null;
          title: string;
          body: string;
        };
      }) => Promise<unknown>;
    };
  },
  input: CreateNotificationInput,
) {
  return db.notification.create({
    data: {
      chapterId: input.chapterId,
      userId: input.userId ?? null,
      title: input.title,
      body: input.body,
    },
  });
}
