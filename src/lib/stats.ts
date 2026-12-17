import { DateTime } from 'luxon'
import type { DurationLikeObject } from 'luxon'

export const STATS_ZONE = 'Europe/Berlin'

export interface StatsTransaction {
  id: number
  offeringId: string
  pricePaidCents: number
  time: number
  deleted: boolean
}

export type RangePreset = 'today' | 'week' | 'month' | 'year' | 'all' | 'custom'

export const RANGE_PRESETS: { value: RangePreset; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'Last 7 days' },
  { value: 'month', label: 'Last 30 days' },
  { value: 'year', label: 'Last 12 months' },
  { value: 'all', label: 'All time' },
]

export interface CustomRange {
  from: string
  to: string
}

export interface StatsRange {
  start: DateTime | null
  end: DateTime
}

export type BucketUnit = 'hour' | 'day' | 'week' | 'month' | 'year'

export interface Bucket {
  start: number
  tick: string
  label: string
}

export interface Series {
  items: number[]
  revenueCents: number[]
}

export interface ProductSales {
  offeringId: string
  items: number
  revenueCents: number
}

export interface RangeStats {
  start: DateTime
  end: DateTime
  buckets: Bucket[]
  total: Series
  byProduct: Map<string, Series>
  products: ProductSales[]
  items: number
  revenueCents: number
  topups: number
  topupCents: number
  payouts: number
  payoutCents: number
}

export const zonedNow = () => DateTime.now().setZone(STATS_ZONE).setLocale('en')

const fromDate = (date: string) =>
  DateTime.fromISO(date, { zone: STATS_ZONE, locale: 'en' })

export const toDateValue = (dateTime: DateTime) =>
  dateTime.toFormat('yyyy-MM-dd')

export const isValidDate = (date: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(date) && fromDate(date).isValid

export const resolveRange = (
  preset: RangePreset,
  custom: CustomRange,
  now: DateTime,
): StatsRange => {
  const today = now.startOf('day')

  switch (preset) {
    case 'today':
      return { start: today, end: now }
    case 'week':
      return { start: today.minus({ days: 6 }), end: now }
    case 'month':
      return { start: today.minus({ days: 29 }), end: now }
    case 'year':
      return { start: now.startOf('month').minus({ months: 11 }), end: now }
    case 'all':
      return { start: null, end: now }
    case 'custom': {
      const end = fromDate(custom.to).plus({ days: 1 })
      return { start: fromDate(custom.from), end: end < now ? end : now }
    }
  }
}

const STEPS: Record<BucketUnit, DurationLikeObject> = {
  hour: { hours: 1 },
  day: { days: 1 },
  week: { weeks: 1 },
  month: { months: 1 },
  year: { years: 1 },
}

const pickUnit = (start: DateTime, end: DateTime): BucketUnit => {
  const days = end.diff(start, 'days').days

  if (days <= 2) return 'hour'
  if (days <= 35) return 'day'
  if (days <= 26 * 7) return 'week'
  if (days <= 6 * 366) return 'month'
  return 'year'
}

const formatTick = (
  start: DateTime,
  unit: BucketUnit,
  bucketCount: number,
  sameYear: boolean,
) => {
  switch (unit) {
    case 'hour':
      return start.toFormat('HH:mm')
    case 'day':
      return start.toFormat(bucketCount <= 7 ? 'ccc' : 'dd.LL.')
    case 'week':
      return start.toFormat('dd.LL.')
    case 'month':
      return start.toFormat(sameYear ? 'LLL' : "LLL ''yy")
    case 'year':
      return start.toFormat('yyyy')
  }
}

const formatBucket = (start: DateTime, end: DateTime, unit: BucketUnit) => {
  const last = end.minus({ milliseconds: 1 })

  switch (unit) {
    case 'hour':
      return `${start.toFormat('ccc, dd.LL., HH:mm')}–${start.plus({ hours: 1 }).toFormat('HH:mm')}`
    case 'day':
      return start.toFormat('ccc, dd.LL.yyyy')
    case 'week':
      return formatPeriod(start, last)
    case 'month':
      return start.toFormat('LLLL yyyy')
    case 'year':
      return start.toFormat('yyyy')
  }
}

const formatPeriod = (from: DateTime, to: DateTime) => {
  if (from.hasSame(to, 'day')) return to.toFormat('dd.LL.yyyy')

  const fromFormat = from.hasSame(to, 'year') ? 'dd.LL.' : 'dd.LL.yyyy'
  return `${from.toFormat(fromFormat)} – ${to.toFormat('dd.LL.yyyy')}`
}

export const formatRange = (start: DateTime, end: DateTime) =>
  formatPeriod(start, end.minus({ milliseconds: 1 }))

const makeBuckets = (start: DateTime, end: DateTime): Bucket[] => {
  const unit = pickUnit(start, end)
  const starts: DateTime[] = []

  for (
    let cursor = start.startOf(unit);
    cursor < end;
    cursor = cursor.plus(STEPS[unit])
  ) {
    starts.push(cursor)
  }

  const sameYear = start.hasSame(end.minus({ milliseconds: 1 }), 'year')

  return starts.map((bucketStart, index) => {
    const next = starts.at(index + 1) ?? end
    return {
      start: bucketStart.toMillis(),
      tick: formatTick(bucketStart, unit, starts.length, sameYear),
      label: formatBucket(
        bucketStart < start ? start : bucketStart,
        next < end ? next : end,
        unit,
      ),
    }
  })
}

const findBucket = (starts: number[], time: number) => {
  let low = 0
  let high = starts.length - 1

  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (starts[middle] <= time) low = middle
    else high = middle - 1
  }

  return low
}

const TRANSFER_MAX_GAP_MS = 60_000

const isTransferPair = (a: StatsTransaction, b: StatsTransaction) =>
  a.offeringId === 'topup' &&
  b.offeringId === 'topup' &&
  a.pricePaidCents !== 0 &&
  a.pricePaidCents === -b.pricePaidCents &&
  a.deleted === b.deleted &&
  Math.abs(a.id - b.id) === 1 &&
  Math.abs(a.time - b.time) <= TRANSFER_MAX_GAP_MS

const findTransferIds = (transactions: StatsTransaction[]) => {
  const ids = new Set<number>()

  for (let index = 0; index + 1 < transactions.length; index++) {
    const [a, b] = [transactions[index], transactions[index + 1]]

    if (isTransferPair(a, b)) {
      ids.add(a.id)
      ids.add(b.id)
      index++
    }
  }

  return ids
}

const sum = (values: number[]) => values.reduce((total, x) => total + x, 0)

export const computeStats = (
  transactions: StatsTransaction[],
  range: StatsRange,
  excludeTransfers: boolean,
): RangeStats => {
  const start =
    range.start ??
    DateTime.fromMillis(
      transactions.reduce(
        (oldest, transaction) => Math.min(oldest, transaction.time),
        range.end.toMillis(),
      ),
      { zone: STATS_ZONE, locale: 'en' },
    )
  const buckets = makeBuckets(start, range.end)
  const bucketStarts = buckets.map((bucket) => bucket.start)
  const [startMillis, endMillis] = [start.toMillis(), range.end.toMillis()]
  const transferIds =
    excludeTransfers ? findTransferIds(transactions) : new Set<number>()

  const newSeries = (): Series => ({
    items: new Array<number>(buckets.length).fill(0),
    revenueCents: new Array<number>(buckets.length).fill(0),
  })
  const total = newSeries()
  const byProduct = new Map<string, Series>()
  const stats = { topups: 0, topupCents: 0, payouts: 0, payoutCents: 0 }

  for (const transaction of transactions) {
    const { time, pricePaidCents, offeringId } = transaction
    if (transaction.deleted || time < startMillis || time >= endMillis) {
      continue
    }

    if (offeringId === 'topup') {
      if (transferIds.has(transaction.id)) continue

      if (pricePaidCents < 0) {
        stats.topups++
        stats.topupCents -= pricePaidCents
      } else if (pricePaidCents > 0) {
        stats.payouts++
        stats.payoutCents += pricePaidCents
      }
      continue
    }

    const index = findBucket(bucketStarts, time)
    let series = byProduct.get(offeringId)
    if (series === undefined) {
      series = newSeries()
      byProduct.set(offeringId, series)
    }

    for (const { items, revenueCents } of [total, series]) {
      items[index]++
      revenueCents[index] += pricePaidCents
    }
  }

  return {
    ...stats,
    start,
    end: range.end,
    buckets,
    total,
    byProduct,
    products: [...byProduct].map(([offeringId, series]) => ({
      offeringId,
      items: sum(series.items),
      revenueCents: sum(series.revenueCents),
    })),
    items: sum(total.items),
    revenueCents: sum(total.revenueCents),
  }
}

const countFormat = new Intl.NumberFormat('de-DE')

export const formatCount = (count: number) => countFormat.format(count)

export const pluralize = (count: number, noun: string) =>
  `${formatCount(count)} ${count === 1 ? noun : `${noun}s`}`
