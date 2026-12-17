'use client'

import { LoaderCircle, Table2, X } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { CustomRangeInputs, RangePicker } from './RangePicker'
import {
  ChartRow,
  SalesChart,
  SalesMetric,
  SalesTable,
  isSalesMetric,
} from './SalesChart'
import { DBOffering, StatsScope } from '@/app/db/db'
import { formatCents } from '@/components/admin/actions/shared'
import { OfferingImage } from '@/components/OfferingImage'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useDataVersion, useOfferings } from '@/hooks/data'
import { useStatsTransactions } from '@/hooks/stats'
import {
  CustomRange,
  ProductSales,
  RangePreset,
  RangeStats,
  computeStats,
  formatCount,
  formatRange,
  pluralize,
  resolveRange,
  toDateValue,
  zonedNow,
} from '@/lib/stats'
import { cn } from '@/lib/utils'

const TEXT: Record<
  StatsScope,
  { sales: string; sold: string; amount: string; cash: string; empty: string }
> = {
  all: {
    sales: 'Sales',
    sold: 'sold',
    amount: 'Revenue',
    cash: 'Cash in',
    empty: 'No sales',
  },
  own: {
    sales: 'Spent',
    sold: 'bought',
    amount: 'Spent',
    cash: 'Topped up',
    empty: 'No purchases',
  },
}

export interface BalanceSummary {
  label: string
  // Credit counts positive, unlike backend balances.
  cents?: number
  detail?: string
}

interface StatisticsAreaProps {
  scope: StatsScope
  balance: BalanceSummary
}

export const StatisticsArea = ({ scope, balance }: StatisticsAreaProps) => {
  const text = TEXT[scope]
  const [preset, setPreset] = useState<RangePreset>('month')
  const [custom, setCustom] = useState<CustomRange>(() => {
    const now = zonedNow()
    return { from: toDateValue(now.minus({ days: 29 })), to: toDateValue(now) }
  })
  const [metric, setMetric] = useState<SalesMetric>('items')
  const [product, setProduct] = useState<string | null>(null)
  const { offerings } = useOfferings()
  const dataVersion = useDataVersion()

  // Recomputed on data changes, so that "today" moves on past midnight.
  const range = useMemo(
    () => resolveRange(preset, custom, zonedNow()),
    [preset, custom, dataVersion],
  )
  const { transactions, isComplete, loadedCount, error, retry } =
    useStatsTransactions(scope, range.start?.toMillis() ?? null)

  const stats = useMemo(
    () =>
      isComplete ?
        computeStats(
          transactions,
          // Includes what was booked since `range` was resolved.
          resolveRange(preset, custom, zonedNow()),
          scope === 'all',
        )
      : undefined,
    [transactions, isComplete, preset, custom, scope],
  )

  // Keeps showing the last stats while those of another range load.
  const [shownStats, setShownStats] = useState(stats)
  if (stats !== undefined && stats !== shownStats) setShownStats(stats)
  const shown = stats ?? shownStats
  const isStale = stats === undefined

  const offeringsById = useMemo(
    () => new Map(offerings?.map((offering) => [offering.name, offering])),
    [offerings],
  )

  const caption =
    range.start !== null ? formatRange(range.start, range.end)
    : stats !== undefined ? formatRange(stats.start, stats.end)
    : undefined

  return (
    <div className="@container flex flex-col gap-4">
      <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-2">
        <RangePicker
          preset={preset}
          onChange={(next) => {
            if (next === 'custom' && preset !== 'custom') {
              setCustom({
                from: toDateValue(range.start ?? shown?.start ?? range.end),
                to: toDateValue(range.end),
              })
            }
            setPreset(next)
          }}
        />
        {preset === 'custom' ?
          <CustomRangeInputs
            range={custom}
            today={toDateValue(zonedNow())}
            onChange={setCustom}
          />
        : caption !== undefined && (
            <span className="text-sm text-muted-foreground">{caption}</span>
          )
        }
        {error !== undefined ?
          <span className="flex items-center gap-2 text-sm text-red-400">
            Could not load transactions.
            <Button variant="outline" size="sm" onClick={retry}>
              Retry
            </Button>
          </span>
        : !isComplete && (
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" />
              {loadedCount === 0 ?
                'Loading…'
              : `${pluralize(loadedCount, 'transaction')} loaded…`}
            </span>
          )
        }
      </div>

      <div className="grid grid-cols-2 gap-4 @2xl:grid-cols-3">
        <StatTile
          label={text.sales}
          value={shown && formatCents(shown.revenueCents)}
          detail={shown && `${pluralize(shown.items, 'item')} ${text.sold}`}
          stale={isStale}
        />
        <StatTile
          label={text.cash}
          value={shown && formatCents(shown.topupCents)}
          detail={shown && formatCashDetail(shown)}
          stale={isStale}
        />
        <StatTile
          className="col-span-2 @2xl:col-span-1"
          label={balance.label}
          hint="Now"
          value={
            balance.cents === undefined ? undefined : formatCents(balance.cents)
          }
          detail={balance.detail}
        />
      </div>

      <SalesCard
        stats={shown}
        stale={isStale}
        metric={metric}
        onMetricChange={setMetric}
        product={product}
        onProductChange={setProduct}
        offerings={offeringsById}
        text={text}
      />
    </div>
  )
}

const formatCashDetail = (stats: RangeStats) => [
  pluralize(stats.topups, 'top-up'),
  ...(stats.payouts === 0 ?
    []
  : [`${formatCents(stats.payoutCents)} paid out`]),
]

interface StatTileProps {
  label: string
  value: string | undefined
  // One line each.
  detail?: string | string[]
  hint?: string
  stale?: boolean
  className?: string
}

const StatTile = (props: StatTileProps) => {
  const { label, value, detail, hint, stale, className } = props

  return (
    <Card size="sm" className={cn('gap-1', className)}>
      <div className="flex items-baseline justify-between gap-2 px-(--card-spacing) text-sm text-muted-foreground">
        <span>{label}</span>
        {hint !== undefined && <span className="text-xs">{hint}</span>}
      </div>
      {value === undefined ?
        <Skeleton className="mx-(--card-spacing) my-1 h-6 w-28" />
      : <span
          className={cn(
            'px-(--card-spacing) text-xl font-semibold transition-opacity @lg:text-2xl',
            stale && 'opacity-50',
          )}
        >
          {value}
        </span>
      }
      {detail !== undefined && (
        <span
          className={cn(
            'grid px-(--card-spacing) text-xs text-muted-foreground transition-opacity',
            stale && 'opacity-50',
          )}
        >
          {[detail].flat().map((line) => (
            <span key={line}>{line}</span>
          ))}
        </span>
      )}
    </Card>
  )
}

interface SalesCardProps {
  stats: RangeStats | undefined
  stale: boolean
  metric: SalesMetric
  onMetricChange: (metric: SalesMetric) => void
  product: string | null
  onProductChange: (product: string | null) => void
  offerings: Map<string, DBOffering>
  text: (typeof TEXT)[StatsScope]
}

const SalesCard = (props: SalesCardProps) => {
  const { stats, stale, metric, onMetricChange, product, onProductChange } =
    props
  const { offerings, text } = props
  const [showTable, setShowTable] = useState(false)
  const headerRef = useRef<HTMLDivElement>(null)

  const rows = useMemo((): ChartRow[] => {
    if (stats === undefined) return []

    const series = product === null ? stats.total : stats.byProduct.get(product)
    return stats.buckets.map((bucket, index) => ({
      ...bucket,
      items: series?.items[index] ?? 0,
      revenueCents: series?.revenueCents[index] ?? 0,
    }))
  }, [stats, product])

  const selected =
    product === null ? stats : (
      stats?.products.find((sales) => sales.offeringId === product)
    )
  const productName = product === null ? undefined : nameOf(offerings, product)

  const selectProduct = (next: string | null) => {
    onProductChange(next)
    if (
      next !== null &&
      (headerRef.current?.getBoundingClientRect().top ?? 0) < 0
    ) {
      headerRef.current?.scrollIntoView({
        behavior:
          window.matchMedia('(prefers-reduced-motion: reduce)').matches ?
            'auto'
          : 'smooth',
      })
    }
  }

  return (
    <Card className="[--card-spacing:--spacing(4)] @xl:[--card-spacing:--spacing(6)]">
      <CardHeader ref={headerRef} className="scroll-mt-4">
        <div className="flex flex-col gap-3 @md/card-header:flex-row @md/card-header:items-start @md/card-header:justify-between">
          <div className="grid min-w-0 gap-1">
            <CardTitle className="flex min-w-0 items-center gap-1">
              {product !== null && (
                <OfferingImage
                  src={offerings.get(product)?.imageUrl}
                  size={24}
                  alt=""
                  className="mr-1 size-6 shrink-0 object-contain"
                />
              )}
              <span className="min-w-0 text-pretty">
                {productName ?? 'All products'}
              </span>
              {product !== null && (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="text-muted-foreground"
                  aria-label="Show all products"
                  onClick={() => onProductChange(null)}
                >
                  <X />
                </Button>
              )}
            </CardTitle>
            <CardDescription
              className={cn('transition-opacity', stale && 'opacity-50')}
            >
              {stats === undefined ?
                <Skeleton className="h-5 w-40" />
              : `${pluralize(selected?.items ?? 0, 'item')} · ${formatCents(selected?.revenueCents ?? 0)}`
              }
            </CardDescription>
          </div>

          <div className="flex items-center justify-between gap-2">
            <Tabs
              value={metric}
              onValueChange={(value) => {
                if (isSalesMetric(value)) onMetricChange(value)
              }}
            >
              <TabsList>
                <TabsTrigger value="items" className="px-3">
                  Items
                </TabsTrigger>
                <TabsTrigger value="revenue" className="px-3">
                  {text.amount}
                </TabsTrigger>
              </TabsList>
            </Tabs>
            <Button
              variant={showTable ? 'secondary' : 'ghost'}
              size="icon"
              aria-label="Show as table"
              aria-pressed={showTable}
              title="Show as table"
              onClick={() => setShowTable(!showTable)}
            >
              <Table2 />
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className={cn('transition-opacity', stale && 'opacity-50')}>
        {stats === undefined ?
          <Skeleton className="h-60" />
        : (selected?.items ?? 0) === 0 ?
          <p className="flex h-60 items-center justify-center text-center text-sm text-muted-foreground">
            {`${text.empty}${productName === undefined ? '' : ` of ${productName}`} in this period`}
          </p>
        : showTable ?
          <SalesTable rows={rows} amountLabel={text.amount} />
        : <SalesChart rows={rows} metric={metric} />}
      </CardContent>

      {stats !== undefined && stats.products.length !== 0 && (
        <>
          <Separator />
          <CardContent
            className={cn('transition-opacity', stale && 'opacity-50')}
          >
            <ProductBreakdown
              products={stats.products}
              metric={metric}
              selected={product}
              onSelect={selectProduct}
              offerings={offerings}
              amountLabel={text.amount}
            />
          </CardContent>
        </>
      )}
    </Card>
  )
}

const TOP_PRODUCTS = 8

const nameOf = (offerings: Map<string, DBOffering>, offeringId: string) =>
  offerings.get(offeringId)?.readableName ?? offeringId

interface ProductBreakdownProps {
  products: ProductSales[]
  metric: SalesMetric
  selected: string | null
  onSelect: (product: string | null) => void
  offerings: Map<string, DBOffering>
  amountLabel: string
}

const ProductBreakdown = (props: ProductBreakdownProps) => {
  const { products, metric, selected, onSelect, offerings, amountLabel } = props
  const [expanded, setExpanded] = useState(false)

  const valueOf = (sales: ProductSales) =>
    metric === 'items' ? sales.items : sales.revenueCents
  const sorted = products.toSorted(
    (a, b) =>
      valueOf(b) - valueOf(a) ||
      nameOf(offerings, a.offeringId).localeCompare(
        nameOf(offerings, b.offeringId),
      ),
  )
  const max = Math.max(1, ...sorted.map(valueOf))

  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] gap-x-3 gap-y-0.5 @md:gap-x-4">
      <div className="col-span-full grid grid-cols-subgrid px-2 pb-1 text-xs text-muted-foreground">
        <span className="col-span-2">Product</span>
        <span className="text-right">Items</span>
        <span className="text-right">{amountLabel}</span>
      </div>

      {(expanded ? sorted : sorted.slice(0, TOP_PRODUCTS)).map((sales) => {
        const isSelected = sales.offeringId === selected
        const value = valueOf(sales)

        return (
          <button
            key={sales.offeringId}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onSelect(isSelected ? null : sales.offeringId)}
            className={cn(
              'col-span-full grid grid-cols-subgrid items-center rounded-md px-2 py-2 text-left text-sm outline-none transition-colors hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50',
              isSelected && 'bg-muted hover:bg-muted',
            )}
          >
            <OfferingImage
              src={offerings.get(sales.offeringId)?.imageUrl}
              size={32}
              alt=""
              className="size-8 shrink-0 object-contain"
            />
            <span className="grid min-w-0 gap-1.5">
              <span className="line-clamp-2">
                {nameOf(offerings, sales.offeringId)}
              </span>
              <span
                className={cn(
                  'h-1.5 rounded-full',
                  selected === null || isSelected ?
                    'bg-chart-1'
                  : 'bg-muted-foreground/30',
                )}
                style={{
                  width: `${(value / max) * 100}%`,
                  minWidth: value > 0 ? '0.375rem' : 0,
                }}
              />
            </span>
            <span className="text-right tabular-nums">
              {formatCount(sales.items)}
            </span>
            <span className="text-right whitespace-nowrap tabular-nums">
              {formatCents(sales.revenueCents)}
            </span>
          </button>
        )
      })}

      {sorted.length > TOP_PRODUCTS && (
        <Button
          variant="ghost"
          size="sm"
          className="col-span-full mt-1 justify-self-start text-muted-foreground"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Show fewer' : `Show all ${sorted.length} products`}
        </Button>
      )}
    </div>
  )
}
