"use client"

import * as React from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"

interface CalendarProps {
  selected?: Date
  onSelect?: (date: Date) => void
  month?: Date
  onMonthChange?: (date: Date) => void
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
]

const DAY_NAMES = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate()
}

function getFirstDayOfMonth(year: number, month: number): number {
  return new Date(year, month, 1).getDay()
}

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
}

function isToday(date: Date): boolean {
  return isSameDay(date, new Date())
}

export function Calendar({ selected, onSelect, month: controlledMonth, onMonthChange }: CalendarProps) {
  const [internalMonth, setInternalMonth] = React.useState(
    controlledMonth || selected || new Date()
  )

  const displayMonth = controlledMonth || internalMonth
  const year = displayMonth.getFullYear()
  const monthIdx = displayMonth.getMonth()

  function setMonth(date: Date) {
    if (onMonthChange) onMonthChange(date)
    else setInternalMonth(date)
  }

  function prevMonth() {
    setMonth(new Date(year, monthIdx - 1, 1))
  }

  function nextMonth() {
    setMonth(new Date(year, monthIdx + 1, 1))
  }

  const daysInMonth = getDaysInMonth(year, monthIdx)
  const firstDay = getFirstDayOfMonth(year, monthIdx)
  const daysInPrevMonth = getDaysInMonth(year, monthIdx - 1)

  // Build calendar grid
  const cells: { day: number; inMonth: boolean; date: Date }[] = []

  // Previous month trailing days
  for (let i = firstDay - 1; i >= 0; i--) {
    const d = daysInPrevMonth - i
    cells.push({ day: d, inMonth: false, date: new Date(year, monthIdx - 1, d) })
  }

  // Current month days
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ day: d, inMonth: true, date: new Date(year, monthIdx, d) })
  }

  // Next month leading days (fill to 42 cells = 6 rows)
  const remaining = 42 - cells.length
  for (let d = 1; d <= remaining; d++) {
    cells.push({ day: d, inMonth: false, date: new Date(year, monthIdx + 1, d) })
  }

  // Build year options (1950 - 2040)
  const years = Array.from({ length: 91 }, (_, i) => 1950 + i)

  return (
    <div className="w-full max-w-[280px] select-none">
      {/* Month/Year navigation */}
      <div className="flex items-center justify-between px-1 pb-3">
        <button
          type="button"
          onClick={prevMonth}
          className="p-1.5 rounded-lg hover:bg-accent transition-colors"
        >
          <ChevronLeft className="w-4 h-4 text-muted-foreground" />
        </button>

        <div className="flex items-center gap-1.5">
          <select
            value={monthIdx}
            onChange={(e) => setMonth(new Date(year, parseInt(e.target.value), 1))}
            className="text-sm font-semibold text-foreground bg-transparent border border-border rounded-md px-2 py-1 cursor-pointer hover:border-border focus:outline-none focus:ring-1 focus:ring-ring/30 appearance-none"
            style={{ backgroundImage: "none" }}
          >
            {MONTH_NAMES.map((m, i) => (
              <option key={i} value={i}>{m}</option>
            ))}
          </select>
          <select
            value={year}
            onChange={(e) => setMonth(new Date(parseInt(e.target.value), monthIdx, 1))}
            className="text-sm font-semibold text-foreground bg-transparent border border-border rounded-md px-2 py-1 cursor-pointer hover:border-border focus:outline-none focus:ring-1 focus:ring-ring/30 appearance-none"
            style={{ backgroundImage: "none" }}
          >
            {years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={nextMonth}
          className="p-1.5 rounded-lg hover:bg-accent transition-colors"
        >
          <ChevronRight className="w-4 h-4 text-muted-foreground" />
        </button>
      </div>

      {/* Day headers */}
      <div className="grid grid-cols-7 mb-1">
        {DAY_NAMES.map((d) => (
          <div key={d} className="text-center text-xs font-medium text-muted-foreground py-1.5">
            {d}
          </div>
        ))}
      </div>

      {/* Day cells */}
      <div className="grid grid-cols-7">
        {cells.map((cell, i) => {
          const isSelected = selected && isSameDay(cell.date, selected)
          const isTodayDate = isToday(cell.date)

          return (
            <button
              key={i}
              type="button"
              onClick={() => onSelect?.(cell.date)}
              className={`
                h-9 w-full text-sm rounded-lg transition-all duration-100
                ${!cell.inMonth ? "text-muted-foreground/50" : "text-foreground hover:bg-primary/10 hover:text-primary"}
                ${isSelected ? "!bg-primary !text-primary-foreground font-semibold shadow-sm" : ""}
                ${isTodayDate && !isSelected ? "font-bold text-primary ring-1 ring-ring/20" : ""}
              `}
            >
              {cell.day}
            </button>
          )
        })}
      </div>
    </div>
  )
}
