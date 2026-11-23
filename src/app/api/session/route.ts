export const runtime = 'edge'
import { NextResponse } from 'next/server'
import { getSession } from '@/app/lib/session'

export const GET = async () => {
  let response: NextResponse
  try {
    response = NextResponse.json({ session: await getSession() })
  } catch (error) {
    // An error status makes clients keep their session and retry.
    console.error('Error while getting session.', error)
    response = NextResponse.json(
      { error: 'Session temporarily unavailable' },
      { status: 503 },
    )
  }

  response.headers.set('Access-Control-Allow-Origin', '*')
  response.headers.set('Access-Control-Allow-Methods', 'GET, OPTIONS')
  response.headers.set('Access-Control-Allow-Headers', 'Content-Type')

  return response
}

export const OPTIONS = () => {
  const response = new NextResponse(null, { status: 204 })

  response.headers.set('Access-Control-Allow-Origin', '*')
  response.headers.set('Access-Control-Allow-Methods', 'GET, OPTIONS')
  response.headers.set('Access-Control-Allow-Headers', 'Content-Type')

  return response
}
