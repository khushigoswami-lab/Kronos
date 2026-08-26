"use client"

import * as React from "react"
import { CalendarIcon, X } from "lucide-react"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"

interface DatePickerProps {
  id?: string
  "aria-label"?: string
  "aria-labelledby"?: string
  value?: string // YYYY-MM-DD format
  onChange: (value: string) => void
  placeholder?: string
  className?: string
  disabled?: boolean
}

const MONTH_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
]

function parseDate(value: string): Date | null {
  if (!value) return null
  const parts = value.split("-")
  if (parts.length !== 3) return null
  const d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]))
  return isNaN(d.getTime()) ? null : d
}

function formatDisplay(date: Date): string {
  const day = String(date.getDate()).padStart(2, "0")
  const month = MONTH_SHORT[date.getMonth()]
  const year = date.getFullYear()
  return `${day}-${month}-${year}`
}

function formatValue(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

export function DatePicker({
  id,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  value,
  onChange,
  placeholder = "Pick a date",
  className,
  disabled,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [month, setMonth] = React.useState<Date>(new Date())

  const date = React.useMemo(() => value ? parseDate(value) : null, [value])

  // Sync month view with selected date
  React.useEffect(() => {
    if (date) setMonth(date)
  }, [date])

  return (
    <Popover open={open && !disabled} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          id={id}
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
          type="button"
          disabled={disabled}
          className={cn(
            "w-full flex items-center gap-2 rounded-lg border border-border px-3 py-2.5 text-sm text-left transition-all bg-card",
            "hover:border-border focus:outline-none focus:ring-2 focus:ring-ring/30 focus:border-primary/50",
            disabled && "bg-muted text-muted-foreground cursor-not-allowed",
            className
          )}
        >
          <CalendarIcon className="h-4 w-4 text-muted-foreground shrink-0" />
          <span className={cn("flex-1", !date && !disabled && "text-muted-foreground")}>
            {date ? formatDisplay(date) : placeholder}
          </span>
          {date && !disabled && (
            <span
              role="button"
              onClick={(e) => {
                e.stopPropagation()
                onChange("")
              }}
              className="p-0.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-3" align="start" sideOffset={4}>
        <Calendar
          selected={date || undefined}
          month={month}
          onMonthChange={setMonth}
          onSelect={(d) => {
            onChange(formatValue(d))
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}
