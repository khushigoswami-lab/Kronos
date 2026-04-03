"use client"

import * as React from "react"
import { format, parse } from "date-fns"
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

  const date = value ? parse(value, "yyyy-MM-dd", new Date()) : undefined
  const isValidDate = date && !isNaN(date.getTime())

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
            !isValidDate && "text-gray-400",
            className
          )}
        >
          <CalendarIcon className="h-4 w-4 text-gray-400 shrink-0" />
          {isValidDate ? format(date, "dd MMM yyyy") : placeholder}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={isValidDate ? date : undefined}
          onSelect={(day) => {
            if (day) {
              onChange(format(day, "yyyy-MM-dd"))
              setOpen(false)
            }
          }}
          defaultMonth={isValidDate ? date : undefined}
          captionLayout="dropdown"
          fromYear={2000}
          toYear={2030}
        />
      </PopoverContent>
    </Popover>
  )
}
