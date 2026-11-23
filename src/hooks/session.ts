/* eslint-disable @typescript-eslint/no-unsafe-assignment */
'use client'

import useSWR from 'swr'

const SESSION_LOCK = 'matekasse-session'
const LOCK_TIMEOUT_MS = 10_000

const requestSession = async () => {
  const res = await fetch('/api/session')
  if (!res.ok) throw new Error('Failed to fetch session')

  const data = (await res.json()) as { session?: string }
  return data.session
}

// Refresh tokens are single-use, so session requests must not overlap, not even
// across tabs: each one has to send the cookies the previous one set.
const fetchSession = async () => {
  if (!('locks' in navigator)) return requestSession()

  const waiting = new AbortController()
  const timeout = window.setTimeout(() => waiting.abort(), LOCK_TIMEOUT_MS)
  return navigator.locks
    .request(SESSION_LOCK, { signal: waiting.signal }, () => {
      window.clearTimeout(timeout)
      return requestSession()
    })
    .catch((error: unknown) => {
      // Gives up waiting in case another tab's request hangs.
      if (waiting.signal.aborted) return requestSession()
      throw error
    })
}

export const useSession = () => {
  const {
    data: session,
    error,
    isLoading,
  } = useSWR('/api/session', fetchSession, { refreshInterval: 30_000 })
  return { session, error, isLoading }
}
