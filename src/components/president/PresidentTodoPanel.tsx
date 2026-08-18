"use client";

import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Loader2, Plus, Trash2, ListTodo } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  usePresidentTodos,
  useCreatePresidentTodo,
  useUpdatePresidentTodo,
  useDeletePresidentTodo,
  type PresidentTodo,
} from "@/hooks/usePresidentDashboard";

export function PresidentTodoPanel({ chapterId }: { chapterId: string }) {
  const { data, isLoading, isError } = usePresidentTodos(chapterId);
  const createTodo = useCreatePresidentTodo(chapterId);
  const updateTodo = useUpdatePresidentTodo(chapterId);
  const deleteTodo = useDeletePresidentTodo(chapterId);

  const [newTitle, setNewTitle] = useState("");
  const [newVisibility, setNewVisibility] = useState<"ALL_MEMBERS" | "ROLE_HOLDERS">(
    "ALL_MEMBERS",
  );

  const canManage = data?.canManage ?? false;
  const todos = data?.data ?? [];

  const openCount = todos.filter((t) => !t.isCompleted).length;
  const doneCount = todos.length - openCount;

  const handleAdd = async () => {
    const title = newTitle.trim();
    if (!title) {
      toast.error("Write what needs to be done");
      return;
    }
    try {
      await createTodo.mutateAsync({ title, visibility: newVisibility });
      setNewTitle("");
      setNewVisibility("ALL_MEMBERS");
      toast.success("To-do added");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to add to-do");
    }
  };

  const handleToggle = async (todo: PresidentTodo) => {
    try {
      await updateTodo.mutateAsync({
        todoId: todo.id,
        data: { isCompleted: !todo.isCompleted },
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update to-do");
    }
  };

  const handleDelete = async (todoId: string) => {
    try {
      await deleteTodo.mutateAsync(todoId);
      toast.success("To-do deleted");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to delete to-do");
    }
  };

  const isPending = createTodo.isPending || updateTodo.isPending || deleteTodo.isPending;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div>
          <CardTitle className="text-base">President To-Do List</CardTitle>
          <CardDescription>
            Tasks from the President, shared with the chapter.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {canManage && (
          <div className="space-y-2 rounded-md border border-border/60 p-3">
            <div className="flex items-center gap-2">
              <Input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="New to-do…"
                className="h-9"
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleAdd();
                }}
              />
              <Select
                value={newVisibility}
                onValueChange={(v) => setNewVisibility(v as "ALL_MEMBERS" | "ROLE_HOLDERS")}
              >
                <SelectTrigger className="h-9 w-[9.5rem] shrink-0" aria-label="Visibility">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL_MEMBERS">All members</SelectItem>
                  <SelectItem value="ROLE_HOLDERS">Role holders</SelectItem>
                </SelectContent>
              </Select>
              <Button size="icon" className="h-9 w-9 shrink-0" onClick={handleAdd} disabled={isPending}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only">Add to-do</span>
              </Button>
            </div>
          </div>
        )}

        {isLoading && (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden="true" />
          </div>
        )}
        {isError && (
          <p className="text-sm text-destructive py-6 text-center" role="alert">
            Could not load the to-do list. Try refreshing the page.
          </p>
        )}
        {!isLoading && !isError && todos.length === 0 && (
          <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
            <ListTodo className="h-8 w-8 mb-2 opacity-50" aria-hidden="true" />
            <p className="text-sm">
              {canManage
                ? "Nothing here yet. Add the President's first to-do above."
                : "No to-dos shared with you yet."}
            </p>
          </div>
        )}
        {!isLoading && !isError && todos.length > 0 && (
          <div className="space-y-1.5">
            {todos.map((todo) => (
              <div
                key={todo.id}
                className="group flex items-start gap-2.5 rounded-md border border-border/60 px-3 py-2"
              >
                <Checkbox
                  checked={todo.isCompleted}
                  onCheckedChange={() => handleToggle(todo)}
                  disabled={!canManage || isPending}
                  aria-label={`Mark "${todo.title}" ${todo.isCompleted ? "open" : "done"}`}
                  className="mt-0.5"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={cn(
                        "text-sm font-medium",
                        todo.isCompleted && "line-through text-muted-foreground",
                      )}
                    >
                      {todo.title}
                    </span>
                    <Badge
                      variant="outline"
                      className="text-[10px] px-1.5 py-0 h-4 font-normal"
                    >
                      {todo.visibility === "ALL_MEMBERS" ? "All members" : "Role holders"}
                    </Badge>
                    {todo.isCompleted && todo.completedAt && (
                      <span className="text-[11px] text-muted-foreground">
                        Done {new Date(todo.completedAt).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                  {todo.notes && (
                    <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                      {todo.notes}
                    </p>
                  )}
                </div>
                {canManage && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                    onClick={() => handleDelete(todo.id)}
                    disabled={isPending}
                    aria-label={`Delete "${todo.title}"`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}

        {!isLoading && !isError && todos.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {doneCount} of {todos.length} done · {openCount} open
          </p>
        )}
      </CardContent>
    </Card>
  );
}
