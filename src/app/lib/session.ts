'use server'

import { cookies } from 'next/headers'
import { jwtDecode } from 'jwt-decode'
import { DateTime } from 'luxon'
import {
  AuthTokens,
  refreshMatekasseSession,
  revokeMatekasseSession,
} from '../db/db'

const REFRESH_MARGIN_SECONDS = 60

// Whole seconds until the token expires, undefined if unknown.
const getSecondsLeft = (token: string): number | undefined => {
  try {
    const { exp } = jwtDecode(token)
    return exp === undefined ? undefined : (
        Math.floor(exp - DateTime.now().toSeconds())
      )
  } catch {
    return undefined
  }
}

export const saveSession = async (tokens: AuthTokens): Promise<void> => {
  const cookieStore = await cookies()

  const options = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
  }
  // Each cookie lasts as long as its token, refresh tokens 30 days.
  cookieStore.set('matekasseJWT', tokens.accessToken, {
    ...options,
    maxAge: getSecondsLeft(tokens.accessToken),
  })
  cookieStore.set('matekasseRefreshToken', tokens.refreshToken, {
    ...options,
    maxAge: getSecondsLeft(tokens.refreshToken),
  })
}

// Throws if the backend is unreachable, as the user is not signed out then.
export const getSession = async (): Promise<string | undefined> => {
  const cookieStore = await cookies()
  const accessToken = cookieStore.get('matekasseJWT')?.value
  const secondsLeft =
    accessToken === undefined ? 0 : (getSecondsLeft(accessToken) ?? 0)

  if (secondsLeft > REFRESH_MARGIN_SECONDS) {
    return accessToken
  }
  const stillValidToken = secondsLeft > 0 ? accessToken : undefined

  const refreshToken = cookieStore.get('matekasseRefreshToken')?.value
  if (refreshToken === undefined) {
    cookieStore.delete('matekasseJWT')
    return undefined
  }

  let tokens: AuthTokens | null
  try {
    tokens = await refreshMatekasseSession(refreshToken)
  } catch (error) {
    if (stillValidToken !== undefined) return stillValidToken
    throw error
  }
  if (tokens === null) return stillValidToken

  await saveSession(tokens)
  return tokens.accessToken
}

export const deleteSession = async (): Promise<void> => {
  const cookieStore = await cookies()
  const refreshToken = cookieStore.get('matekasseRefreshToken')?.value
  if (refreshToken !== undefined) {
    await revokeMatekasseSession(refreshToken)
  }
  cookieStore.delete('matekasseJWT')
  cookieStore.delete('matekasseRefreshToken')
}
