"use client"

import * as React from "react"
import { DayPicker } from "react-day-picker"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { cn } from "@/lib/utils"

function Calendar({
  className,
  ...props
}: React.ComponentProps<typeof DayPicker>) {
  return (
    <DayPicker
      className={cn("p-3", className)}
      components={{
        Chevron: ({ orientation }) => {
          return orientation === "left" ? (
            <ChevronLeft className="h-4 w-4" />
          ) : (
            <ChevronRight className="h-4 w-4" />
          )
        },
      }}
      styles={{
        months: { display: "flex", flexDirection: "column", gap: "0.5rem" },
        month_caption: {
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          height: "2rem",
          position: "relative",
        },
        caption_label: { fontSize: "0.875rem", fontWeight: 500 },
        nav: { display: "flex", alignItems: "center", gap: "0.25rem" },
        button_previous: {
          position: "absolute",
          left: 0,
          top: 0,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: "2rem",
          height: "2rem",
          background: "transparent",
          border: "none",
          borderRadius: "0.375rem",
          cursor: "pointer",
          opacity: 0.6,
        },
        button_next: {
          position: "absolute",
          right: 0,
          top: 0,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: "2rem",
          height: "2rem",
          background: "transparent",
          border: "none",
          borderRadius: "0.375rem",
          cursor: "pointer",
          opacity: 0.6,
        },
        month_grid: { width: "100%", borderCollapse: "collapse" },
        weekdays: { display: "flex" },
        weekday: {
          width: "2.25rem",
          fontSize: "0.75rem",
          fontWeight: 500,
          color: "#9ca3af",
          textAlign: "center",
        },
        week: { display: "flex", width: "100%", marginTop: "0.25rem" },
        day: {
          height: "2.25rem",
          width: "2.25rem",
          textAlign: "center",
          fontSize: "0.875rem",
          padding: 0,
        },
        day_button: {
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: "2.25rem",
          height: "2.25rem",
          borderRadius: "0.5rem",
          border: "none",
          background: "transparent",
          cursor: "pointer",
          fontSize: "0.875rem",
          color: "#1f2937",
          transition: "all 150ms",
        },
        today: {
          fontWeight: 700,
          color: "#cc0000",
        },
        selected: {
          background: "#cc0000",
          color: "white",
          borderRadius: "0.5rem",
          fontWeight: 600,
        },
        outside: { opacity: 0.4 },
        disabled: { opacity: 0.3, cursor: "default" },
        range_middle: { background: "#fee2e2", borderRadius: 0 },
      }}
      {...props}
    />
  )
}

Calendar.displayName = "Calendar"

export { Calendar }
