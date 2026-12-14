/**
 * New-account helper.
 *
 * The app never creates an account by itself. It opens the platform's own sign-up
 * page in a normal Chrome window, and the Publisher Autofill extension fills in the
 * fields when Jake clicks "Fill". Jake checks them, does any verification code or
 * "are you human" step himself, and clicks the platform's button. Nothing here
 * submits a form, clicks a button on a page, or drives the browser.
 *
 * The extension asks this file for the details over a local-only web address
 * (127.0.0.1) with a random key that changes every time the app starts.
 */
import { app, clipboard, safeStorage } from 'electron'
import { spawn } from 'node:child_process'
import { randomBytes, randomInt } from 'node:crypto'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { join } from 'node:path'
import * as db from './db'
import type { Account, Platform } from '../shared/types'

// ---------- passwords (encrypted with Windows' own protection) ----------

const LOWER = 'abcdefghijkmnpqrstuvwxyz'
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const DIGITS = '23456789'
const SYMBOLS = '!#$%&*?@'

export function generatePassword(length = 18): string {
  const all = LOWER + UPPER + DIGITS + SYMBOLS
  const pick = (set: string): string => set[randomInt(set.length)]
  const chars = [pick(LOWER), pick(UPPER), pick(DIGITS), pick(SYMBOLS)]
  while (chars.length < length) chars.push(pick(all))
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join('')
}

export function encrypt(plain: string): string {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows encryption is not available, so the password was not saved')
  return 'v1:' + safeStorage.encryptString(plain).toString('base64')
}

export function decrypt(stored: string): string {
  if (!stored) return ''
  if (!stored.startsWith('v1:')) throw new Error('Unknown password format')
  return safeStorage.decryptString(Buffer.from(stored.slice(3), 'base64'))
}

export const newEncryptedPassword = (): string => encrypt(generatePassword())

/** Copies text; a password copy is wiped from the clipboard after 45 seconds if still there. */
export function copy(text: string, sensitive = false): void {
  clipboard.writeText(text)
  if (!sensitive) return
  setTimeout(async () => {
    // readText is async in newer Electron and sync in older; await works for both.
    if ((await clipboard.readText()) === text) clipboard.writeText('')
  }, 45_000)
}

// ---------- Chrome and its profiles ----------

export function findChrome(): string {
  const saved = db.getSetting('chromePath')
  if (saved && existsSync(saved)) return saved
  const roots = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean) as string[]
  for (const r of roots) {
    const p = join(r, 'Google', 'Chrome', 'Application', 'chrome.exe')
    if (existsSync(p)) return p
  }
  return ''
}

const profilesRoot = (): string => join(app.getPath('userData'), 'profiles')

/** Private groups get one profile per identity. Everything else shares one. */
export function profileDirFor(identityId: number, groupId: number): string {
  const g = db.getGroup(groupId)
  return join(profilesRoot(), g?.private ? `identity-${identityId}` : 'shared')
}

export function openInProfile(profileDir: string, url: string): void {
  const chrome = findChrome()
  if (!chrome) throw new Error('Chrome was not found. Choose chrome.exe in Settings')
  mkdirSync(profileDir, { recursive: true })
  const child = spawn(chrome, [`--user-data-dir=${profileDir}`, '--no-first-run', '--no-default-browser-check', url], {
    detached: true,
    stdio: 'ignore',
    windowsHide: false
  })
  child.on('error', (e) => console.error('could not start Chrome', e))
  child.unref()
}

// ---------- sign-up pages ----------

export type SignupStep = 'account' | 'channel'

const SIGNUP_URL: Record<Platform, Record<SignupStep, string>> = {
  instagram: { account: 'https://www.instagram.com/accounts/emailsignup/', channel: 'https://www.instagram.com/accounts/emailsignup/' },
  tiktok: { account: 'https://www.tiktok.com/signup/phone-or-email/email', channel: 'https://www.tiktok.com/signup/phone-or-email/email' },
  // A YouTube channel needs a Google account first. In a shared profile, Jake's existing
  // Google account can own many channels, so the account step is skipped.
  youtube: { account: 'https://accounts.google.com/signup', channel: 'https://www.youtube.com/create_channel' }
}

const HOME_URL: Record<Platform, string> = {
  youtube: 'https://studio.youtube.com/',
  instagram: 'https://www.instagram.com/',
  tiktok: 'https://www.tiktok.com/tiktokstudio/upload'
}

let active: { signupId: number; step: SignupStep } | null = null
/** When the extension last filled each sign-up, so the app can show it worked. */
export const lastFilled = new Map<number, number>()

export function activeSignupId(): number | null {
  return active?.signupId ?? null
}

export function openSignup(signupId: number, step: SignupStep = 'account'): string {
  const s = db.getSignup(signupId)
  if (!s) throw new Error('That sign-up no longer exists')
  const identity = db.getIdentity(s.identityId)
  if (!identity) throw new Error('That identity no longer exists')
  openInProfile(identity.profileDir, SIGNUP_URL[s.platform][step])
  active = { signupId, step }
  if (s.status === 'todo') db.setSignupStatus(signupId, 'opened')
  return 'Opened. Click "Fill" on the page, check the details, then sign up yourself.'
}

export function openAccountHome(a: Account): string {
  if (!a.profileDir) return ''
  openInProfile(a.profileDir, HOME_URL[a.platform])
  return 'Opened'
}

// ---------- local link to the extension ----------

let server: Server | null = null

export const extensionFolder = (): string => join(app.getAppPath(), 'autofill-extension')

const HOSTS: [RegExp, Platform][] = [
  [/(^|\.)instagram\.com$/, 'instagram'],
  [/(^|\.)tiktok\.com$/, 'tiktok'],
  [/(^|\.)(youtube\.com|google\.com)$/, 'youtube']
]

const PLATFORM_LABEL: Record<Platform, string> = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok' }

function detailsFor(host: string): { status: number; body: unknown } {
  if (!active) return { status: 404, body: { error: 'Nothing to fill. Click "Open sign-up" in Publisher first.' } }
  const s = db.getSignup(active.signupId)
  const identity = s && db.getIdentity(s.identityId)
  if (!s || !identity) return { status: 404, body: { error: 'That sign-up was removed in Publisher.' } }
  const pagePlatform = HOSTS.find(([re]) => re.test(host))?.[1]
  if (pagePlatform !== s.platform) {
    return { status: 409, body: { error: `Publisher is set up for the ${PLATFORM_LABEL[s.platform]} sign-up of ${identity.name}, not this site.` } }
  }
  lastFilled.set(s.id, Date.now())
  const [y, m, d] = identity.birthday.split('-').map((n) => Number(n))
  const fullName = `${identity.firstName} ${identity.lastName}`.trim() || identity.name
  return {
    status: 200,
    body: {
      who: identity.name,
      platform: s.platform,
      step: active.step,
      email: identity.email,
      displayName: identity.name,
      fullName,
      firstName: identity.firstName || identity.name,
      lastName: identity.lastName,
      username: identity.username,
      password: decrypt(s.passwordEnc),
      bio: identity.bio,
      birthday: y && m && d ? { year: y, month: m, day: d } : null
    }
  }
}

export function startLocalLink(onFilled: () => void): void {
  const token = randomBytes(24).toString('hex')
  server = createServer((req, res) => {
    const send = (status: number, body: unknown): void => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(body))
    }
    if (req.headers['x-publisher-key'] !== token) return send(403, { error: 'Wrong key' })
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (req.method === 'GET' && url.pathname === '/ping') return send(200, { ok: true })
    if (req.method === 'GET' && url.pathname === '/details') {
      try {
        const r = detailsFor(url.searchParams.get('host') ?? '')
        if (r.status === 200) onFilled()
        return send(r.status, r.body)
      } catch (e) {
        return send(500, { error: (e as Error).message })
      }
    }
    send(404, { error: 'Not found' })
  })
  server.listen(0, '127.0.0.1', () => {
    const addr = server!.address()
    if (!addr || typeof addr === 'string') return
    const folder = extensionFolder()
    try {
      mkdirSync(folder, { recursive: true })
      writeFileSync(join(folder, 'connection.json'), JSON.stringify({ port: addr.port, key: token }))
    } catch (e) {
      console.error('could not write the extension connection file', e)
    }
  })
}

export function stopLocalLink(): void {
  server?.close()
  server = null
}
