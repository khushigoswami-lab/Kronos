"use client";

import { signOut, useSession } from "next-auth/react";
import { LogOut, Settings, User } from "lucide-react";
import Link from "next/link";

import { useParams } from "next/navigation";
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
import { maySeeSettingsNavigation } from "@/lib/roles/settings-navigation";

interface UserMenuProps {
  variant?: "header" | "sidebar";
}

export function UserMenu({ variant = "header" }: UserMenuProps) {
  const { data: session } = useSession();
  const params = useParams();
  const slug = params?.chapterSlug as string;

  if (!session?.user) {
    return null;
  }

  const initials = getInitials(
    session.user.firstName,
    session.user.lastName
  );
  const showSettings = maySeeSettingsNavigation(session.user);

  const buttonClassName = variant === "sidebar"
    ? "flex items-center gap-3 p-3 rounded-md w-full justify-start hover:bg-accent transition-colors"
    : "flex items-center gap-3 p-2 rounded-md hover:bg-accent transition-colors";

  const textVisibility = variant === "sidebar"
    ? "block"
    : "hidden md:block";

  const getRoleLabel = () => {
    if (session.user.role === "SUPER_ADMIN") return "Super Admin";
    if (session.user.role === "CHAPTER_ADMIN") return "Chapter Admin";
    if (session.user.designations && session.user.designations.length > 0) {
      return session.user.designations
        .map((d) => d.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()))
        .join(", ");
    }
    return "Leadership Team";
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className={buttonClassName}>
          <Avatar className="h-8 w-8">
            <AvatarFallback className="bg-primary text-primary-foreground text-sm">
              {initials}
            </AvatarFallback>
          </Avatar>
          <div className={cn(textVisibility, "text-left flex-1 min-w-0")}>
            <p className="text-sm font-medium text-foreground truncate">
              {session.user.firstName} {session.user.lastName}
            </p>
            <p className="text-xs text-muted-foreground truncate">
              {getRoleLabel()}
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
        {showSettings && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href={slug ? `/${slug}/settings?tab=account` : "/settings?tab=account"} className="flex items-center cursor-pointer">
                <User className="mr-2 h-4 w-4" />
                Profile
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href={slug ? `/${slug}/settings?tab=chapter` : "/settings?tab=chapter"} className="flex items-center cursor-pointer">
                <Settings className="mr-2 h-4 w-4" />
                Settings
              </Link>
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="text-destructive focus:text-destructive cursor-pointer"
          onClick={() => signOut({ callbackUrl: "/" })}
        >
          <LogOut className="mr-2 h-4 w-4" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
