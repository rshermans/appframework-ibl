import { createHash, createHmac, timingSafeEqual } from 'crypto'

/**
 * Master-password access to the admin area. Independent of Google sign-in and of the database,
 * and closed unless ADMIN_PASSWORD is set on the server with enough length.
 */
export const ADMIN_COOKIE = 'ibl_admin'
export const ADMIN_SESSION_SECONDS = 8 * 60 * 60
export const ADMIN_MIN_PASSWORD_LENGTH = 12

const secret = (): string | null => {
  const value = process.env.ADMIN_PASSWORD ?? ''
  return value.length >= ADMIN_MIN_PASSWORD_LENGTH ? value : null
}

export const isAdminConfigured = (): boolean => secret() !== null

const digest = (value: string) => createHash('sha256').update(value).digest()
const sign = (payload: string, key: string) => createHmac('sha256', key).update(payload).digest('hex')

export function verifyAdminPassword(candidate: string): boolean {
  const key = secret()
  return key !== null && timingSafeEqual(digest(candidate), digest(key))
}

export function createAdminToken(now = Date.now()): string {
  const key = secret()
  if (!key) throw new Error('ADMIN_PASSWORD is not configured')
  const expires = String(now + ADMIN_SESSION_SECONDS * 1000)
  return `${expires}.${sign(expires, key)}`
}

/** Changing the password invalidates every open session, since it is the signing key. */
export function verifyAdminToken(token: string | undefined | null, now = Date.now()): boolean {
  const key = secret()
  if (!key || !token) return false
  const [expires, signature] = token.split('.')
  if (!expires || !signature || !(Number(expires) > now)) return false
  return timingSafeEqual(digest(signature), digest(sign(expires, key)))
}
