import { createPrivateKey, createSign } from 'node:crypto'
import { WEB } from '../playwright.config'

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')

/** A session token shaped like Clerk's, signed with this run's key. The API checks it like a real one. */
export function tokenFor(user: string, lifetime = 600): string {
  const now = Math.floor(Date.now() / 1000)
  const body = `${b64({ alg: 'RS256', typ: 'JWT', cat: 'cl_B7d4PD111AAA' })}.${b64({ sub: user, azp: WEB, iat: now - 60, nbf: now - 60, exp: now + lifetime })}`
  const signature = createSign('RSA-SHA256').update(body).sign(createPrivateKey(process.env.E2E_CLERK_KEY!), 'base64url')
  return `${body}.${signature}`
}

export const as = (user: string) => ({ Authorization: `Bearer ${tokenFor(user)}` })
export const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
export const newUser = () => `user_${uid()}`
