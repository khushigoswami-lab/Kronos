"use client";

import { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Inbox } from "lucide-react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  title?: string;
  message?: string;
  icon?: ReactNode;
  action?: {
    label: string;
    onClick: () => void;
  };
  className?: string;
  fullHeight?: boolean;
}

export function EmptyState({
  title = "No data found",
  message = "There's nothing to display here yet.",
  icon,
  action,
  className,
  fullHeight = false,
}: EmptyStateProps) {
  return (
    <Card className={cn(fullHeight && "min-h-[300px]", className)}>
      <CardContent
        className={cn(
          "flex flex-col items-center justify-center text-center py-12",
          fullHeight && "min-h-[300px]"
        )}
      >
        <div className="p-3 bg-muted rounded-full mb-4">
          {icon || <Inbox className="h-6 w-6 text-muted-foreground" />}
        </div>
        <h3 className="font-semibold text-foreground mb-1">{title}</h3>
        <p className="text-sm text-muted-foreground max-w-sm mb-4">{message}</p>
        {action && (
          <Button variant="outline" onClick={action.onClick}>
            {action.label}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

interface NoChapterSelectedProps {
  message?: string;
  className?: string;
}

export function NoChapterSelected({
  message = "Please select a chapter to view this content.",
  className,
}: NoChapterSelectedProps) {
  return (
    <EmptyState
      title="No Chapter Selected"
      message={message}
      icon={<Inbox className="h-6 w-6 text-status-warning-text" />}
      className={className}
    />
  );
}
