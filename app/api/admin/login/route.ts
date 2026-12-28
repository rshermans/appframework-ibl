import { NextResponse } from 'next/server'
import { ADMIN_COOKIE, ADMIN_SESSION_SECONDS, createAdminToken, verifyAdminPassword } from '@/lib/adminAuth'

export const dynamic = 'force-dynamic'

// Best effort only (each serverless instance counts on its own): the long password is the real defence.
const MAX_FAILURES = 10
const WINDOW_MS = 10 * 60 * 1000
let failures: number[] = []

const back = (req: Request, query: string) => NextResponse.redirect(new URL(`/telemetry${query}`, req.url), 303)

export async function POST(req: Request) {
  const now = Date.now()
  failures = failures.filter((at) => now - at < WINDOW_MS)
  if (failures.length >= MAX_FAILURES) return back(req, '?admin=wait')

  const form = await req.formData().catch(() => null)
  if (!verifyAdminPassword(String(form?.get('password') ?? ''))) {
    failures.push(now)
    await new Promise((resolve) => setTimeout(resolve, 1000))
    return back(req, '?admin=denied')
  }

  const response = back(req, '')
  response.cookies.set(ADMIN_COOKIE, createAdminToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: ADMIN_SESSION_SECONDS,
  })
  return response
}
