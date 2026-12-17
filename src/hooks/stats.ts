'use client'

import { DateTime } from 'luxon'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useDataVersion } from './data'
import { useSession } from './session'
import {
  DBStatsTransactionsPage,
  StatsScope,
  fetchStatsTransactions,
} from '@/app/db/db'
import { StatsTransaction } from '@/lib/stats'

const NEWEST_CURSOR = 2 ** 31 - 1
const FIRST_PAGE_SIZE = 1000
const MAX_PAGE_SIZE = 5000
const REFRESH_PAGE_SIZE = 250
const MAX_REFRESH_PAGES = 8

interface LoadedTransactions {
  transactions: StatsTransaction[]
  cursor: number | null
  pageSize: number
}

const INITIAL: LoadedTransactions = {
  transactions: [],
  cursor: NEWEST_CURSOR,
  pageSize: FIRST_PAGE_SIZE,
}

const parseTimestamp = (timestamp: string) => {
  const millis = Date.parse(`${timestamp}Z`)
  return Number.isNaN(millis) ?
      DateTime.fromISO(timestamp, { zone: 'UTC' }).toMillis()
    : millis
}

const toStatsTransactions = (page: DBStatsTransactionsPage) =>
  page.edges.map(({ node }): StatsTransaction => ({
    id: node.id,
    offeringId: node.offeringId,
    pricePaidCents: node.pricePaidCents,
    time: parseTimestamp(node.timestamp),
    deleted: node.deleted,
  }))

const isLastPage = (page: DBStatsTransactionsPage, pageSize: number) =>
  page.edges.length < pageSize || !page.pageInfo.hasNextPage

export const useStatsTransactions = (
  scope: StatsScope,
  since: number | null,
  enabled = true,
) => {
  const { session } = useSession()
  const hasSession = session !== undefined
  const dataVersion = useDataVersion()
  const [loaded, setLoaded] = useState(INITIAL)
  const [error, setError] = useState<string | undefined>(undefined)
  const loadedRef = useRef(loaded)
  const loadingCursor = useRef<number | null>(null)

  useEffect(() => {
    loadedRef.current = loaded
  }, [loaded])

  const oldestTime = loaded.transactions.at(-1)?.time
  const isComplete =
    loaded.cursor === null ||
    (since !== null && oldestTime !== undefined && oldestTime < since)

  useEffect(() => {
    const { cursor, pageSize } = loaded
    if (
      session === undefined ||
      !enabled ||
      isComplete ||
      error !== undefined ||
      cursor === null ||
      loadingCursor.current === cursor
    ) {
      return
    }

    loadingCursor.current = cursor

    const loadOlder = async () => {
      const response = await fetchStatsTransactions(
        session,
        scope,
        cursor,
        pageSize,
      )
      if (loadingCursor.current === cursor) loadingCursor.current = null

      const page = response.data
      if (page === null) {
        setError(response.errors?.join(', ') ?? 'Request returned no data')
        return
      }

      setLoaded((cur) =>
        cur.cursor === cursor ?
          {
            transactions: [...cur.transactions, ...toStatsTransactions(page)],
            cursor: isLastPage(page, pageSize) ? null : page.pageInfo.endCursor,
            pageSize: Math.min(pageSize * 2, MAX_PAGE_SIZE),
          }
        : cur,
      )
    }

    void loadOlder()
  }, [hasSession, enabled, isComplete, loaded.cursor, error])

  useEffect(() => {
    const newestId = loadedRef.current.transactions.at(0)?.id
    if (session === undefined || !enabled || newestId === undefined) return

    const loadNewest = async () => {
      const fresh: StatsTransaction[] = []
      let cursor = NEWEST_CURSOR
      let reachedEnd = false
      let reachedLoaded = false

      for (let pages = 0; pages < MAX_REFRESH_PAGES; pages++) {
        const response = await fetchStatsTransactions(
          session,
          scope,
          cursor,
          REFRESH_PAGE_SIZE,
        )
        const page = response.data
        if (page === null) return

        fresh.push(...toStatsTransactions(page))
        cursor = page.pageInfo.endCursor
        reachedEnd = isLastPage(page, REFRESH_PAGE_SIZE)
        reachedLoaded = page.edges.some(({ node }) => node.id <= newestId)
        if (reachedEnd || reachedLoaded) break
      }

      const oldestFreshId = fresh.at(-1)?.id ?? -Infinity

      setLoaded((cur) =>
        reachedEnd || reachedLoaded ?
          {
            ...cur,
            transactions: [
              ...fresh,
              ...cur.transactions.filter(
                (transaction) => transaction.id < oldestFreshId,
              ),
            ],
            cursor: reachedEnd ? null : cur.cursor,
          }
        : { transactions: fresh, cursor, pageSize: FIRST_PAGE_SIZE },
      )
    }

    void loadNewest()
  }, [dataVersion])

  const retry = useCallback(() => setError(undefined), [])

  return {
    transactions: loaded.transactions,
    isComplete,
    loadedCount: loaded.transactions.length,
    error,
    retry,
  }
}
