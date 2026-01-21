"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { BookOpen, Zap, Award, GraduationCap } from "lucide-react";
import {
  CEU_QUICK_WINS,
  CEU_MEDIUM_EFFORT,
  CEU_HIGH_EFFORT,
  type CEUMethod,
} from "@/lib/constants/ceu-methods";
import { cn } from "@/lib/utils";

interface CEUMethodsDialogProps {
  children: React.ReactNode;
}

export function CEUMethodsDialog({ children }: CEUMethodsDialogProps) {
  return (
    <Dialog>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-w-md sm:max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <GraduationCap className="h-5 w-5 text-blue-600" />
            How to Earn CEUs
          </DialogTitle>
          <DialogDescription>
            Chapter Education Units can be earned through various BNI activities
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 mt-2">
          {/* Quick Wins Section */}
          <MethodSection
            title="Quick Wins"
            subtitle="Low effort, easy to complete"
            icon={<Zap className="h-4 w-4 text-green-600" />}
            methods={CEU_QUICK_WINS}
            accentColor="green"
          />

          {/* Medium Effort Section */}
          <MethodSection
            title="Moderate Effort"
            subtitle="Workshops and events"
            icon={<BookOpen className="h-4 w-4 text-amber-600" />}
            methods={CEU_MEDIUM_EFFORT}
            accentColor="amber"
          />

          {/* High Effort Section */}
          <MethodSection
            title="Higher Commitment"
            subtitle="Programs and leadership"
            icon={<Award className="h-4 w-4 text-blue-600" />}
            methods={CEU_HIGH_EFFORT}
            accentColor="blue"
          />
        </div>

        <div className="mt-4 pt-4 border-t">
          <p className="text-xs text-muted-foreground text-center">
            CEU points are automatically tracked when activities are reported to BNI Connect
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

interface MethodSectionProps {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  methods: CEUMethod[];
  accentColor: "green" | "amber" | "blue";
}

function MethodSection({
  title,
  subtitle,
  icon,
  methods,
  accentColor,
}: MethodSectionProps) {
  const bgColors = {
    green: "bg-green-50 dark:bg-green-950/50",
    amber: "bg-amber-50 dark:bg-amber-950/50",
    blue: "bg-blue-50 dark:bg-blue-950/50",
  };

  const badgeColors = {
    green: "bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300",
    amber: "bg-amber-100 text-amber-700 dark:bg-amber-900 dark:text-amber-300",
    blue: "bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300",
  };

  if (methods.length === 0) return null;

  return (
    <div className={cn("rounded-lg p-3", bgColors[accentColor])}>
      <div className="flex items-center gap-2 mb-2">
        {icon}
        <div>
          <h3 className="font-medium text-sm">{title}</h3>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>
      </div>
      <div className="space-y-2">
        {methods.map((method) => (
          <div
            key={method.id}
            className="flex items-center justify-between bg-background/80 rounded-md px-3 py-2"
          >
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium truncate">{method.name}</p>
              <p className="text-xs text-muted-foreground truncate">
                {method.description}
              </p>
            </div>
            <Badge
              variant="secondary"
              className={cn("ml-2 flex-shrink-0", badgeColors[accentColor])}
            >
              {method.points} {method.points === 1 ? "pt" : "pts"}
            </Badge>
          </div>
        ))}
      </div>
    </div>
  );
}

export default CEUMethodsDialog;
