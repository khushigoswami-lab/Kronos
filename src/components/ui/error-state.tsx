"use client";

import { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { AlertCircle, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
  retryLabel?: string;
  icon?: ReactNode;
  className?: string;
  fullHeight?: boolean;
}

export function ErrorState({
  title = "Error loading data",
  message = "Something went wrong. Please try again.",
  onRetry,
  retryLabel = "Try Again",
  icon,
  className,
  fullHeight = false,
}: ErrorStateProps) {
  return (
    <Card className={cn(fullHeight && "min-h-[300px]", className)}>
      <CardContent
        className={cn(
          "flex flex-col items-center justify-center text-center py-12",
          fullHeight && "min-h-[300px]"
        )}
      >
        <div className="p-3 bg-status-error rounded-full mb-4">
          {icon || <AlertCircle className="h-6 w-6 text-status-error-text" />}
        </div>
        <h3 className="font-semibold text-foreground mb-1">{title}</h3>
        <p className="text-sm text-muted-foreground max-w-sm mb-4">{message}</p>
        {onRetry && (
          <Button variant="outline" onClick={onRetry}>
            <RefreshCw className="h-4 w-4 mr-2" />
            {retryLabel}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

interface InlineErrorProps {
  message: string;
  onRetry?: () => void;
  className?: string;
}

export function InlineError({ message, onRetry, className }: InlineErrorProps) {
  return (
    <div
      className={cn(
        "bg-status-error border border-destructive/20 rounded-lg p-4 flex items-center gap-3",
        className
      )}
    >
      <AlertCircle className="h-5 w-5 text-destructive flex-shrink-0" />
      <div className="flex-1">
        <p className="text-status-error-text text-sm font-medium">Error</p>
        <p className="text-status-error-text text-sm">{message}</p>
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}
