'use client'

import { useId } from 'react'
import { Area, AreaChart, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts'
import { formatCents } from '@/components/admin/actions/shared'
import { formatCount, pluralize } from '@/lib/stats'

export type SalesMetric = 'items' | 'revenue'

export const isSalesMetric = (value: unknown): value is SalesMetric =>
  value === 'items' || value === 'revenue'

export interface ChartRow {
  start: number
  tick: string
  label: string
  items: number
  revenueCents: number
}

const AXIS_TICK = { fill: 'var(--muted-foreground)', fontSize: 12 }
// Fewer points read better with markers, a single one only shows with one.
const MAX_MARKED_POINTS = 16
// A ring in the card color keeps markers apart from the line.
const MARKER = {
  r: 4,
  fill: 'var(--chart-1)',
  stroke: 'var(--card)',
  strokeWidth: 2,
}

const euroTickFormat = new Intl.NumberFormat('de-DE', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})

interface SalesChartProps {
  rows: ChartRow[]
  metric: SalesMetric
}

export const SalesChart = ({ rows, metric }: SalesChartProps) => {
  const fillId = `sales-fill-${useId().replace(/[^\w-]/g, '')}`
  const ticks = new Map(rows.map((row) => [row.start, row.tick]))
  const data = rows.map((row) => ({
    ...row,
    value: metric === 'items' ? row.items : row.revenueCents / 100,
  }))

  return (
    <AreaChart
      responsive
      data={data}
      style={{ width: '100%', height: 240 }}
      className="[&_.recharts-cartesian-axis-tick]:tabular-nums"
      margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
    >
      <defs>
        <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.2} />
          <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
        </linearGradient>
      </defs>
      <CartesianGrid vertical={false} stroke="var(--border)" />
      <XAxis
        dataKey="start"
        tickFormatter={(start: number) => ticks.get(start) ?? ''}
        tick={AXIS_TICK}
        tickLine={false}
        axisLine={{ stroke: 'var(--border)' }}
        interval="preserveStartEnd"
        minTickGap={16}
      />
      <YAxis
        width="auto"
        tick={AXIS_TICK}
        tickLine={false}
        axisLine={false}
        allowDecimals={metric === 'revenue'}
        tickFormatter={(value: number) =>
          metric === 'items' ? formatCount(value) : euroTickFormat.format(value)
        }
      />
      <Tooltip
        cursor={{ stroke: 'var(--muted-foreground)', strokeOpacity: 0.5 }}
        isAnimationActive={false}
        content={({ active, payload }) => (
          <SalesTooltip
            active={active}
            row={payload.at(0)?.payload as ChartRow | undefined}
            metric={metric}
          />
        )}
      />
      <Area
        type="monotone"
        dataKey="value"
        stroke="var(--chart-1)"
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
        fill={`url(#${fillId})`}
        dot={rows.length <= MAX_MARKED_POINTS ? MARKER : false}
        activeDot={{ ...MARKER, r: 5 }}
        animationDuration={500}
      />
    </AreaChart>
  )
}

interface SalesTooltipProps {
  active: boolean
  row: ChartRow | undefined
  metric: SalesMetric
}

const SalesTooltip = ({ active, row, metric }: SalesTooltipProps) => {
  if (!active || row === undefined) return null

  const items = pluralize(row.items, 'item')
  const amount = formatCents(row.revenueCents)

  return (
    <div className="grid gap-0.5 rounded-md bg-popover px-3 py-2 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10">
      <span className="font-semibold">
        {metric === 'items' ? items : amount}
      </span>
      <span className="text-muted-foreground">
        {metric === 'items' ? amount : items}
      </span>
      <span className="text-xs text-muted-foreground">{row.label}</span>
    </div>
  )
}

interface SalesTableProps {
  rows: ChartRow[]
  amountLabel: string
}

// The chart's values without hovering, also for screen readers.
export const SalesTable = ({ rows, amountLabel }: SalesTableProps) => (
  <table className="w-full text-sm">
    <thead className="text-xs text-muted-foreground">
      <tr>
        <th className="pb-2 text-left font-normal">Period</th>
        <th className="pb-2 pl-3 text-right font-normal">Items</th>
        <th className="pb-2 pl-3 text-right font-normal">{amountLabel}</th>
      </tr>
    </thead>
    <tbody className="tabular-nums">
      {rows.map((row) => (
        <tr key={row.start} className="border-t">
          <td className="py-1.5">{row.label}</td>
          <td className="py-1.5 pl-3 text-right">{formatCount(row.items)}</td>
          <td className="py-1.5 pl-3 text-right whitespace-nowrap">
            {formatCents(row.revenueCents)}
          </td>
        </tr>
      ))}
    </tbody>
  </table>
)
