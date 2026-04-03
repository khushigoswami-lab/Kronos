"use client";

import { useState } from "react";
import { useUsers, useCreateUser, useDeleteUser, useUpdateUser } from "@/hooks/useUsers";
import { useChapters } from "@/hooks/useChapters";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { UserForm } from "@/components/forms/UserForm";
import { formatDate } from "@/lib/utils";
import { Plus, Search, Trash2, Loader2, Key, Copy, Check } from "lucide-react";
import { toast } from "sonner";

export default function UsersPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"ACTIVE" | "INACTIVE" | "PENDING" | "all">("all");
  const [page, setPage] = useState(1);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const { data, isLoading, error } = useUsers({
    search: search || undefined,
    status: status === "all" ? undefined : status,
    page,
    limit: 10,
  });

  const { data: chaptersData } = useChapters({ limit: 100 });
  const chapters = chaptersData?.data || [];

  const createUser = useCreateUser();
  const deleteUser = useDeleteUser();
  const updateUser = useUpdateUser();

  const handleCreateUser = async (formData: {
    email: string;
    firstName: string;
    lastName: string;
    chapterId: string;
  }) => {
    try {
      const result = await createUser.mutateAsync({
        ...formData,
        role: "CHAPTER_ADMIN",
      });
      setTempPassword(result.tempPassword);
      toast.success("User created successfully");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create user");
    }
  };

  const handleResetPassword = async (id: string, name: string) => {
    if (!confirm(`Reset password for "${name}"?`)) {
      return;
    }

    try {
      const result = await updateUser.mutateAsync({
        id,
        data: { resetPassword: true },
      });
      if (result.newPassword) {
        setTempPassword(result.newPassword);
        setIsDialogOpen(true);
      }
      toast.success("Password reset successfully");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to reset password");
    }
  };

  const handleDeleteUser = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to deactivate "${name}"?`)) {
      return;
    }

    try {
      await deleteUser.mutateAsync(id);
      toast.success("User deactivated successfully");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to deactivate user");
    }
  };

  const handleCopyPassword = () => {
    if (tempPassword) {
      navigator.clipboard.writeText(tempPassword);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleCloseDialog = () => {
    setIsDialogOpen(false);
    setTempPassword(null);
    setCopied(false);
  };

  const getStatusBadgeVariant = (userStatus: string) => {
    switch (userStatus) {
      case "ACTIVE":
        return "default";
      case "PENDING":
        return "secondary";
      case "INACTIVE":
        return "outline";
      default:
        return "secondary";
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-bold text-foreground">Users</h1>
        <Dialog open={isDialogOpen} onOpenChange={handleCloseDialog}>
          <DialogTrigger asChild>
            <Button onClick={() => { setTempPassword(null); setIsDialogOpen(true); }}>
              <Plus className="h-4 w-4 mr-2" aria-hidden="true" />
              Add User
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {tempPassword ? "User Created" : "Create Chapter Admin"}
              </DialogTitle>
              <DialogDescription>
                {tempPassword
                  ? "Save the temporary password below. It will only be shown once."
                  : "Add a new chapter admin account."}
              </DialogDescription>
            </DialogHeader>

            {tempPassword ? (
              <div className="space-y-4">
                <div className="p-4 bg-status-warning border border-status-warning-border rounded-lg">
                  <p className="text-sm text-status-warning-text mb-2 font-medium">
                    Temporary Password
                  </p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 p-2 bg-card rounded border font-mono text-sm">
                      {tempPassword}
                    </code>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleCopyPassword}
                      aria-label={copied ? "Copied!" : "Copy password"}
                    >
                      {copied ? (
                        <Check className="h-4 w-4 text-status-success-text" aria-hidden="true" />
                      ) : (
                        <Copy className="h-4 w-4" aria-hidden="true" />
                      )}
                    </Button>
                  </div>
                  <p className="text-xs text-status-warning-text mt-2">
                    Send this to the user securely. They should change it on first login.
                  </p>
                </div>
                <Button onClick={handleCloseDialog} className="w-full">
                  Done
                </Button>
              </div>
            ) : (
              <UserForm
                chapters={chapters}
                onSubmit={handleCreateUser}
                isLoading={createUser.isPending}
                submitLabel="Create User"
              />
            )}
          </DialogContent>
        </Dialog>
      </div>

      <div className="bg-card rounded-lg shadow border">
        <div className="p-4 border-b flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <Input
              placeholder="Search users..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-10"
            />
          </div>
          <Select
            value={status}
            onValueChange={(value) => {
              setStatus(value as "ACTIVE" | "INACTIVE" | "PENDING" | "all");
              setPage(1);
            }}
          >
            <SelectTrigger className="w-40">
              <SelectValue placeholder="Filter by status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="ACTIVE">Active</SelectItem>
              <SelectItem value="INACTIVE">Inactive</SelectItem>
              <SelectItem value="PENDING">Pending</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden="true" />
          </div>
        ) : error ? (
          <div className="p-6 text-center text-destructive">
            Failed to load users. Please try again.
          </div>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Chapter</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Last Login</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data?.data.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                      No users found
                    </TableCell>
                  </TableRow>
                ) : (
                  data?.data.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell className="font-medium">
                        {user.firstName} {user.lastName}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{user.email}</TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {user.role.replace("_", " ")}
                        </Badge>
                      </TableCell>
                      <TableCell>{user.chapter?.name || "-"}</TableCell>
                      <TableCell>
                        <Badge variant={getStatusBadgeVariant(user.status)}>
                          {user.status}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {user.lastLoginAt ? formatDate(user.lastLoginAt) : "Never"}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="transition-colors duration-150"
                            onClick={() =>
                              handleResetPassword(
                                user.id,
                                `${user.firstName} ${user.lastName}`
                              )
                            }
                            disabled={updateUser.isPending}
                            aria-label={`Reset password for ${user.firstName} ${user.lastName}`}
                          >
                            <Key className="h-4 w-4" aria-hidden="true" />
                          </Button>
                          {user.status === "ACTIVE" && user.role !== "SUPER_ADMIN" && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="transition-colors duration-150"
                              onClick={() =>
                                handleDeleteUser(
                                  user.id,
                                  `${user.firstName} ${user.lastName}`
                                )
                              }
                              disabled={deleteUser.isPending}
                              aria-label={`Deactivate ${user.firstName} ${user.lastName}`}
                            >
                              <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>

            {data && data.pagination.totalPages > 1 && (
              <div className="p-4 border-t flex items-center justify-between">
                <p className="text-sm text-muted-foreground">
                  Showing {(page - 1) * 10 + 1} to{" "}
                  {Math.min(page * 10, data.pagination.total)} of{" "}
                  {data.pagination.total} users
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page === 1}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((p) => p + 1)}
                    disabled={page >= data.pagination.totalPages}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
