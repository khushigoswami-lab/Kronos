"use client"

import * as React from "react"
import { format, parse, isValid } from "date-fns"
import { CalendarIcon } from "lucide-react"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"

interface DatePickerProps {
  value?: string // YYYY-MM-DD format
  onChange: (value: string) => void
  placeholder?: string
  className?: string
  disabled?: boolean
}

export function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  className,
  disabled,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [month, setMonth] = React.useState<Date | undefined>(undefined)

  const date = React.useMemo(() => {
    if (!value) return undefined
    const d = parse(value, "yyyy-MM-dd", new Date())
    return isValid(d) ? d : undefined
  }, [value])

  // Sync displayed month with selected date
  React.useEffect(() => {
    if (date) setMonth(date)
  }, [date])

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          className={cn(
            "w-full flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2.5 text-sm text-left transition-all bg-white",
            "hover:border-gray-300 focus:outline-none focus:ring-2 focus:ring-[#cc0000]/30 focus:border-[#cc0000]/50",
            disabled && "bg-gray-50 text-gray-500 cursor-not-allowed",
            !date && !disabled && "text-gray-400",
            className
          )}
        >
          <CalendarIcon className="h-4 w-4 text-gray-400 shrink-0" />
          <span>
            {date ? format(date, "dd MMM yyyy") : disabled && value ? value : placeholder}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start" sideOffset={4}>
        {/* Month/Year quick navigation */}
        <div className="flex items-center gap-2 px-3 pt-3 pb-1">
          <select
            value={month ? month.getMonth() : new Date().getMonth()}
            onChange={(e) => {
              const m = month || new Date()
              setMonth(new Date(m.getFullYear(), parseInt(e.target.value), 1))
            }}
            className="flex-1 text-sm border border-gray-200 rounded-md px-2 py-1 focus:outline-none focus:ring-1 focus:ring-[#cc0000]/30"
          >
            {["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].map((m, i) => (
              <option key={i} value={i}>{m}</option>
            ))}
          </select>
          <select
            value={month ? month.getFullYear() : new Date().getFullYear()}
            onChange={(e) => {
              const m = month || new Date()
              setMonth(new Date(parseInt(e.target.value), m.getMonth(), 1))
            }}
            className="w-20 text-sm border border-gray-200 rounded-md px-2 py-1 focus:outline-none focus:ring-1 focus:ring-[#cc0000]/30"
          >
            {Array.from({ length: 80 }, (_, i) => 1960 + i).map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>
        <Calendar
          mode="single"
          selected={date}
          month={month}
          onMonthChange={setMonth}
          onSelect={(day) => {
            if (day) {
              onChange(format(day, "yyyy-MM-dd"))
              setOpen(false)
            }
          }}
        />
      </PopoverContent>
    </Popover>
  )
}
