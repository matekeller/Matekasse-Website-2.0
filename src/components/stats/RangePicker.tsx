'use client'

import { CalendarRange, ChevronDown } from 'lucide-react'
import { Fragment, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import {
  CustomRange,
  RANGE_PRESETS,
  RangePreset,
  isValidDate,
} from '@/lib/stats'

const OPTIONS = [
  ...RANGE_PRESETS,
  { value: 'custom', label: 'Custom range' },
] as const

const isRangePreset = (value: unknown): value is RangePreset =>
  OPTIONS.some((option) => option.value === value)

interface RangePickerProps {
  preset: RangePreset
  onChange: (preset: RangePreset) => void
}

export const RangePicker = ({ preset, onChange }: RangePickerProps) => {
  const label = OPTIONS.find((option) => option.value === preset)?.label

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="outline" className="touch-manipulation" />}
      >
        <CalendarRange data-icon="inline-start" />
        {label}
        <ChevronDown data-icon="inline-end" className="text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-auto min-w-48">
        <DropdownMenuRadioGroup
          value={preset}
          onValueChange={(value) => {
            if (isRangePreset(value)) onChange(value)
          }}
        >
          {OPTIONS.map(({ value, label }) => (
            <Fragment key={value}>
              {value === 'custom' && <DropdownMenuSeparator />}
              <DropdownMenuRadioItem
                value={value}
                closeOnClick
                className="pointer-coarse:py-2.5"
              >
                {label}
              </DropdownMenuRadioItem>
            </Fragment>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

interface CustomRangeInputsProps {
  range: CustomRange
  // The latest day to pick, as yyyy-MM-dd.
  today: string
  onChange: (range: CustomRange) => void
}

// Moves the other day along, so the range never ends before it starts.
const clampRange = (
  range: CustomRange,
  changed: keyof CustomRange,
  today: string,
): CustomRange => {
  const from = range.from > today ? today : range.from
  const to = range.to > today ? today : range.to

  if (from <= to) return { from, to }
  return changed === 'from' ? { from, to: from } : { from: to, to }
}

export const CustomRangeInputs = (props: CustomRangeInputsProps) => {
  const { range, today, onChange } = props
  // Date fields are empty while typed into, which keeps the last range.
  const [draft, setDraft] = useState(range)

  const update = (changed: keyof CustomRange, value: string) => {
    const next = { ...draft, [changed]: value }

    if (isValidDate(next.from) && isValidDate(next.to)) {
      const clamped = clampRange(next, changed, today)
      setDraft(clamped)
      onChange(clamped)
    } else {
      setDraft(next)
    }
  }

  return (
    <div className="flex items-center gap-2">
      <Input
        type="date"
        aria-label="First day"
        className="w-auto scheme-dark"
        value={draft.from}
        max={today}
        onChange={(event) => update('from', event.target.value)}
      />
      <span className="text-muted-foreground">–</span>
      <Input
        type="date"
        aria-label="Last day"
        className="w-auto scheme-dark"
        value={draft.to}
        max={today}
        onChange={(event) => update('to', event.target.value)}
      />
    </div>
  )
}
