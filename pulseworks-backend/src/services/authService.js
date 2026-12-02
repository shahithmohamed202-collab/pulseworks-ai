import {
  createHmac,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto'
import { promisify } from 'node:util'

const scrypt = promisify(scryptCallback)
const tokenLifetimeSeconds = 60 * 60
const tokenIssuer = 'pulseworks-api'

function authError(message, status, code) {
  const error = new Error(message)
  error.status = status
  error.code = code
  error.safeMessage = true
  return error
}

function getJwtSecret() {
  const secret = process.env.JWT_SECRET
  if (!secret || Buffer.byteLength(secret) < 32) {
    throw authError('Authentication is not configured.', 503, 'AUTH_NOT_CONFIGURED')
  }
  return secret
}

function base64Url(value) {
  return Buffer.from(value).toString('base64url')
}

export async function hashPassword(password) {
  const salt = randomBytes(16)
  const hash = await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 })
  return `scrypt$16384$8$1$${salt.toString('base64url')}$${hash.toString('base64url')}`
}

export async function verifyPassword(password, encodedHash) {
  const [algorithm, n, r, p, saltValue, hashValue] = String(encodedHash || '').split('$')
  if (
    algorithm !== 'scrypt' ||
    n !== '16384' ||
    r !== '8' ||
    p !== '1' ||
    !saltValue ||
    !hashValue
  ) {
    return false
  }

  const salt = Buffer.from(saltValue, 'base64url')
  const expected = Buffer.from(hashValue, 'base64url')
  if (salt.length !== 16 || expected.length !== 64) return false
  const actual = await scrypt(password, salt, expected.length, { N: 16384, r: 8, p: 1 })
  return timingSafeEqual(expected, actual)
}

export function signAuthToken(userId) {
  const now = Math.floor(Date.now() / 1000)
  const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const payload = base64Url(JSON.stringify({
    iss: tokenIssuer,
    sub: String(userId),
    iat: now,
    exp: now + tokenLifetimeSeconds,
  }))
  const input = `${header}.${payload}`
  const signature = createHmac('sha256', getJwtSecret()).update(input).digest('base64url')
  return `${input}.${signature}`
}

export function verifyAuthToken(token) {
  if (typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 3) return null

  try {
    const [headerPart, payloadPart, signaturePart] = parts
    const header = JSON.parse(Buffer.from(headerPart, 'base64url').toString('utf8'))
    const payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'))
    if (header.alg !== 'HS256' || header.typ !== 'JWT' || payload.iss !== tokenIssuer) return null

    const expected = createHmac('sha256', getJwtSecret())
      .update(`${headerPart}.${payloadPart}`)
      .digest()
    const received = Buffer.from(signaturePart, 'base64url')
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null

    const now = Math.floor(Date.now() / 1000)
    if (
      typeof payload.sub !== 'string' ||
      !/^[a-f\d]{24}$/i.test(payload.sub) ||
      !Number.isInteger(payload.exp) ||
      payload.exp <= now
    ) {
      return null
    }
    return { userId: payload.sub }
  } catch (error) {
    if (error.code === 'AUTH_NOT_CONFIGURED') throw error
    return null
  }
}

export function authCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: tokenLifetimeSeconds * 1000,
  }
}

export function authCookieClearOptions() {
  const options = { ...authCookieOptions() }
  delete options.maxAge
  return options
}

export function authCookieName() {
  return 'pulseworks_session'
}

export function safeCompareSecret(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string') return false
  const providedDigest = createHmac('sha256', 'pulseworks-bootstrap-comparison')
    .update(provided)
    .digest()
  const expectedDigest = createHmac('sha256', 'pulseworks-bootstrap-comparison')
    .update(expected)
    .digest()
  return timingSafeEqual(providedDigest, expectedDigest) && provided.length === expected.length
}

export function authServiceError(message, status, code) {
  return authError(message, status, code)
}
