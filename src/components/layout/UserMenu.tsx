"use client";

import { signOut, useSession } from "next-auth/react";
import { LogOut, Settings, User } from "lucide-react";
import Link from "next/link";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getInitials, cn } from "@/lib/utils";

interface UserMenuProps {
  variant?: "header" | "sidebar";
}

export function UserMenu({ variant = "header" }: UserMenuProps) {
  const { data: session } = useSession();

  if (!session?.user) {
    return null;
  }

  const initials = getInitials(
    session.user.firstName,
    session.user.lastName
  );

  const buttonClassName = variant === "sidebar"
    ? "flex items-center gap-3 p-3 rounded-md w-full justify-start hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
    : "flex items-center gap-3 p-2 rounded-md hover:bg-gray-100 transition-colors";

  const textVisibility = variant === "sidebar"
    ? "block"
    : "hidden md:block";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className={buttonClassName}>
          <Avatar className="h-8 w-8">
            <AvatarFallback className="bg-bni-red text-white text-sm">
              {initials}
            </AvatarFallback>
          </Avatar>
          <div className={cn(textVisibility, "text-left flex-1 min-w-0")}>
            <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
              {session.user.firstName} {session.user.lastName}
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {session.user.role === "SUPER_ADMIN" ? "Super Admin" : "Chapter Admin"}
            </p>
          </div>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={variant === "sidebar" ? "start" : "end"}
        className="w-56"
      >
        <DropdownMenuLabel>
          <div className="flex flex-col space-y-1">
            <p className="text-sm font-medium">
              {session.user.firstName} {session.user.lastName}
            </p>
            <p className="text-xs text-muted-foreground">
              {session.user.email}
            </p>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/settings" className="flex items-center cursor-pointer">
            <User className="mr-2 h-4 w-4" />
            Profile
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/settings" className="flex items-center cursor-pointer">
            <Settings className="mr-2 h-4 w-4" />
            Settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="text-destructive focus:text-destructive cursor-pointer"
          onClick={() => signOut({ callbackUrl: "/login" })}
        >
          <LogOut className="mr-2 h-4 w-4" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
