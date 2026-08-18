import { z } from "zod";

export const createMeetingScriptSchema = z.object({
  title: z.string().min(1, "Title is required").max(120, "Title is too long"),
  content: z.string().min(1, "Script content is required").max(20000),
});

export const updateMeetingScriptSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  content: z.string().min(1).max(20000).optional(),
});

export const createPresidentTodoSchema = z.object({
  title: z.string().min(1, "Title is required").max(200, "Title is too long"),
  notes: z.string().max(2000).nullable().optional(),
  visibility: z.enum(["ALL_MEMBERS", "ROLE_HOLDERS"]).optional(),
});

export const updatePresidentTodoSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  notes: z.string().max(2000).nullable().optional(),
  visibility: z.enum(["ALL_MEMBERS", "ROLE_HOLDERS"]).optional(),
  isCompleted: z.boolean().optional(),
});
