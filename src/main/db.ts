import { DatabaseSync } from 'node:sqlite'
import type {
  Account,
  Group,
  GroupColor,
  Identity,
  IdentityPatch,
  NewAccount,
  NewIdentity,
  Platform,
  Post,
  PostKind,
  PostStatus,
  Settings,
  Signup,
  SignupStatus,
  Video,
  VideoText
} from '../shared/types'

let db: DatabaseSync

export function openDb(file: string): void {
  db = new DatabaseSync(file)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      platform TEXT NOT NULL,
      name TEXT NOT NULL,
      handle TEXT NOT NULL DEFAULT '',
      grp TEXT NOT NULL DEFAULT 'me',
      enabled INTEGER NOT NULL DEFAULT 1,
      hashtags TEXT NOT NULL DEFAULT '',
      connected INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS videos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL,
      source_path TEXT NOT NULL,
      source_mtime REAL NOT NULL DEFAULT 0,
      clean_path TEXT,
      status TEXT NOT NULL DEFAULT 'cleaning',
      error TEXT,
      duration_sec REAL,
      width INTEGER,
      height INTEGER,
      removed_tags TEXT NOT NULL DEFAULT '[]',
      leftover_tags TEXT NOT NULL DEFAULT '[]',
      title TEXT NOT NULL DEFAULT '',
      caption_youtube TEXT NOT NULL DEFAULT '',
      caption_instagram TEXT NOT NULL DEFAULT '',
      caption_tiktok TEXT NOT NULL DEFAULT '',
      added_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (source_path, source_mtime)
    );
    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      video_id INTEGER NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      caption TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL,
      detail TEXT,
      scheduled_at TEXT,
      finished_at TEXT,
      url TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT 'blue',
      private INTEGER NOT NULL DEFAULT 0,
      sort INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS identities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      username TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      first_name TEXT NOT NULL DEFAULT '',
      last_name TEXT NOT NULL DEFAULT '',
      birthday TEXT NOT NULL DEFAULT '',
      bio TEXT NOT NULL DEFAULT '',
      profile_dir TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS signups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      identity_id INTEGER NOT NULL REFERENCES identities(id) ON DELETE CASCADE,
      platform TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'todo',
      account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
      password_enc TEXT NOT NULL DEFAULT '',
      UNIQUE (identity_id, platform)
    );
  `)
  migrate()
}

/** Brings a database from an older version of the app up to date. Safe to run every start. */
function migrate(): void {
  const cols = (db.prepare('PRAGMA table_info(accounts)').all() as { name: string }[]).map((c) => c.name)
  if (!cols.includes('group_id')) db.exec('ALTER TABLE accounts ADD COLUMN group_id INTEGER')
  if (!cols.includes('profile_dir')) db.exec('ALTER TABLE accounts ADD COLUMN profile_dir TEXT')

  // The first version had two fixed groups, stored as text on each account.
  const count = (db.prepare('SELECT COUNT(*) AS n FROM groups').get() as { n: number }).n
  if (count === 0) {
    const me = addGroup('Me', 'blue', false)
    const anon = addGroup('Anonymous', 'purple', true)
    db.prepare("UPDATE accounts SET group_id = ? WHERE group_id IS NULL AND grp = 'anonymous'").run(anon)
    db.prepare('UPDATE accounts SET group_id = ? WHERE group_id IS NULL').run(me)
  }
  // Anything left without a group (should not happen) goes to the first group.
  db.prepare('UPDATE accounts SET group_id = (SELECT id FROM groups ORDER BY sort, id LIMIT 1) WHERE group_id IS NULL OR group_id NOT IN (SELECT id FROM groups)').run()
}

// ---------- groups ----------

interface GroupRow {
  id: number
  name: string
  color: GroupColor
  private: number
  sort: number
}

export function listGroups(): Group[] {
  return (db.prepare('SELECT * FROM groups ORDER BY sort, id').all() as unknown as GroupRow[]).map((r) => ({ ...r, private: !!r.private }))
}

export function addGroup(name: string, color: GroupColor, isPrivate: boolean): number {
  const sort = (db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM groups').get() as { n: number }).n
  const res = db.prepare('INSERT INTO groups (name, color, private, sort) VALUES (?, ?, ?, ?)').run(name.trim() || 'New group', color, isPrivate ? 1 : 0, sort)
  return Number(res.lastInsertRowid)
}

export function updateGroup(id: number, patch: Partial<Pick<Group, 'name' | 'color' | 'private'>>): void {
  if (patch.name !== undefined && patch.name.trim()) db.prepare('UPDATE groups SET name = ? WHERE id = ?').run(patch.name.trim(), id)
  if (patch.color !== undefined) db.prepare('UPDATE groups SET color = ? WHERE id = ?').run(patch.color, id)
  if (patch.private !== undefined) db.prepare('UPDATE groups SET private = ? WHERE id = ?').run(patch.private ? 1 : 0, id)
}

export function removeGroup(id: number, moveTo: number): void {
  if (id === moveTo) throw new Error('Pick a different group to move the accounts to')
  if (!db.prepare('SELECT 1 FROM groups WHERE id = ?').get(moveTo)) throw new Error('That group no longer exists')
  db.exec('BEGIN')
  try {
    db.prepare('UPDATE accounts SET group_id = ? WHERE group_id = ?').run(moveTo, id)
    db.prepare('UPDATE identities SET group_id = ? WHERE group_id = ?').run(moveTo, id)
    db.prepare('DELETE FROM groups WHERE id = ?').run(id)
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

export function reorderGroups(ids: number[]): void {
  const stmt = db.prepare('UPDATE groups SET sort = ? WHERE id = ?')
  ids.forEach((id, i) => stmt.run(i, id))
}

export function getGroup(id: number): Group | undefined {
  return listGroups().find((g) => g.id === id)
}

// ---------- settings ----------

export function getSetting(key: string): string {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined
  return row?.value ?? ''
}

export function setSetting(key: string, value: string): void {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)
}

export function getSettings(): Settings {
  return {
    watchFolder: getSetting('watchFolder'),
    cleanFolder: getSetting('cleanFolder'),
    ntfyTopic: getSetting('ntfyTopic'),
    chromePath: getSetting('chromePath'),
    extensionFolder: '' // filled in by the main process
  }
}

// ---------- accounts ----------

interface AccountRow {
  id: number
  platform: Platform
  name: string
  handle: string
  group_id: number
  enabled: number
  hashtags: string
  connected: number
  profile_dir: string | null
}

const toAccount = (r: AccountRow): Account => ({
  id: r.id,
  platform: r.platform,
  name: r.name,
  handle: r.handle,
  groupId: r.group_id,
  enabled: !!r.enabled,
  hashtags: r.hashtags,
  connected: !!r.connected,
  profileDir: r.profile_dir
})

export function listAccounts(): Account[] {
  const rows = db.prepare('SELECT * FROM accounts ORDER BY name COLLATE NOCASE, platform').all() as unknown as AccountRow[]
  return rows.map(toAccount)
}

export function getAccount(id: number): Account | undefined {
  const r = db.prepare('SELECT * FROM accounts WHERE id = ?').get(id) as unknown as AccountRow | undefined
  return r ? toAccount(r) : undefined
}

export function addAccount(a: NewAccount & { profileDir?: string | null }): number {
  const res = db.prepare('INSERT INTO accounts (platform, name, handle, group_id, hashtags, profile_dir) VALUES (?, ?, ?, ?, ?, ?)').run(
    a.platform,
    a.name.trim(),
    a.handle.trim(),
    a.groupId,
    a.hashtags.trim(),
    a.profileDir ?? null
  )
  return Number(res.lastInsertRowid)
}

export function updateAccount(id: number, patch: Partial<NewAccount> & { enabled?: boolean }): void {
  const cols: Record<string, string | number> = {}
  if (patch.name !== undefined) cols.name = patch.name.trim()
  if (patch.handle !== undefined) cols.handle = patch.handle.trim()
  if (patch.groupId !== undefined) cols.group_id = patch.groupId
  if (patch.platform !== undefined) cols.platform = patch.platform
  if (patch.hashtags !== undefined) cols.hashtags = patch.hashtags.trim()
  if (patch.enabled !== undefined) cols.enabled = patch.enabled ? 1 : 0
  const keys = Object.keys(cols)
  if (!keys.length) return
  db.prepare(`UPDATE accounts SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => cols[k]), id)
}

export function removeAccount(id: number): void {
  db.prepare('DELETE FROM accounts WHERE id = ?').run(id)
}

// ---------- videos ----------

interface VideoRow {
  id: number
  filename: string
  source_path: string
  clean_path: string | null
  status: Video['status']
  error: string | null
  duration_sec: number | null
  width: number | null
  height: number | null
  removed_tags: string
  leftover_tags: string
  title: string
  caption_youtube: string
  caption_instagram: string
  caption_tiktok: string
  added_at: string
}

const toVideo = (r: VideoRow): Video => ({
  id: r.id,
  filename: r.filename,
  sourcePath: r.source_path,
  cleanPath: r.clean_path,
  status: r.status,
  error: r.error,
  durationSec: r.duration_sec,
  width: r.width,
  height: r.height,
  removedTags: JSON.parse(r.removed_tags),
  leftoverTags: JSON.parse(r.leftover_tags),
  title: r.title,
  captionYoutube: r.caption_youtube,
  captionInstagram: r.caption_instagram,
  captionTiktok: r.caption_tiktok,
  addedAt: r.added_at
})

export function listVideos(): Video[] {
  return (db.prepare('SELECT * FROM videos ORDER BY id DESC').all() as unknown as VideoRow[]).map(toVideo)
}

export function getVideo(id: number): Video | undefined {
  const r = db.prepare('SELECT * FROM videos WHERE id = ?').get(id) as unknown as VideoRow | undefined
  return r ? toVideo(r) : undefined
}

/** Returns the new id, or null when this exact file was already added. */
export function insertVideo(filename: string, sourcePath: string, mtime: number, title: string): number | null {
  const res = db
    .prepare('INSERT OR IGNORE INTO videos (filename, source_path, source_mtime, title) VALUES (?, ?, ?, ?)')
    .run(filename, sourcePath, mtime, title)
  return res.changes ? Number(res.lastInsertRowid) : null
}

export function markVideoCleaning(id: number): void {
  db.prepare("UPDATE videos SET status = 'cleaning', error = NULL WHERE id = ?").run(id)
}

export function markVideoReady(
  id: number,
  v: { cleanPath: string; durationSec: number | null; width: number | null; height: number | null; removedTags: string[]; leftoverTags: string[] }
): void {
  db.prepare(
    "UPDATE videos SET status = 'ready', error = NULL, clean_path = ?, duration_sec = ?, width = ?, height = ?, removed_tags = ?, leftover_tags = ? WHERE id = ?"
  ).run(v.cleanPath, v.durationSec, v.width, v.height, JSON.stringify(v.removedTags), JSON.stringify(v.leftoverTags), id)
}

export function markVideoError(id: number, error: string): void {
  db.prepare("UPDATE videos SET status = 'error', error = ? WHERE id = ?").run(error, id)
}

export function saveVideoText(id: number, t: VideoText): void {
  db.prepare('UPDATE videos SET title = ?, caption_youtube = ?, caption_instagram = ?, caption_tiktok = ? WHERE id = ?').run(
    t.title,
    t.captionYoutube,
    t.captionInstagram,
    t.captionTiktok,
    id
  )
}

export function removeVideo(id: number): void {
  db.prepare('DELETE FROM videos WHERE id = ?').run(id)
}

/** Videos left in "cleaning" by a crash or a closed app. */
export function stuckCleaningIds(): number[] {
  return (db.prepare("SELECT id FROM videos WHERE status = 'cleaning'").all() as { id: number }[]).map((r) => r.id)
}

// ---------- posts ----------

export function insertPost(p: { videoId: number; accountId: number; kind: PostKind; caption: string; status: PostStatus; detail: string }): void {
  db.prepare('INSERT INTO posts (video_id, account_id, kind, caption, status, detail) VALUES (?, ?, ?, ?, ?, ?)').run(
    p.videoId,
    p.accountId,
    p.kind,
    p.caption,
    p.status,
    p.detail
  )
}

export function listPosts(): Post[] {
  const rows = db
    .prepare(
      `SELECT p.id, p.video_id AS videoId, p.account_id AS accountId, p.kind, p.caption, p.status, p.detail,
              p.scheduled_at AS scheduledAt, p.finished_at AS finishedAt, p.url, p.created_at AS createdAt,
              v.filename, a.name AS accountName, a.platform, a.group_id AS groupId
       FROM posts p JOIN videos v ON v.id = p.video_id JOIN accounts a ON a.id = p.account_id
       ORDER BY p.id DESC LIMIT 500`
    )
    .all()
  return rows as unknown as Post[]
}

export function removePost(id: number): void {
  db.prepare('DELETE FROM posts WHERE id = ?').run(id)
}

export function clearFinishedPosts(): void {
  db.prepare("DELETE FROM posts WHERE status = 'confirmed'").run()
}

// ---------- new accounts: identities and sign-ups ----------

interface IdentityRow {
  id: number
  group_id: number
  name: string
  username: string
  email: string
  first_name: string
  last_name: string
  birthday: string
  bio: string
  profile_dir: string
  created_at: string
}

interface SignupRow {
  id: number
  identity_id: number
  platform: Platform
  status: SignupStatus
  account_id: number | null
  password_enc: string
}

const toSignup = (r: SignupRow): Signup => ({
  id: r.id,
  identityId: r.identity_id,
  platform: r.platform,
  status: r.status,
  accountId: r.account_id,
  hasPassword: !!r.password_enc
})

const PLATFORM_ORDER: Record<Platform, number> = { youtube: 0, instagram: 1, tiktok: 2 }

export function listIdentities(): Identity[] {
  const rows = db.prepare('SELECT * FROM identities ORDER BY id DESC').all() as unknown as IdentityRow[]
  const signups = (db.prepare('SELECT * FROM signups').all() as unknown as SignupRow[]).map(toSignup)
  return rows.map((r) => ({
    id: r.id,
    groupId: r.group_id,
    name: r.name,
    username: r.username,
    email: r.email,
    firstName: r.first_name,
    lastName: r.last_name,
    birthday: r.birthday,
    bio: r.bio,
    profileDir: r.profile_dir,
    createdAt: r.created_at,
    signups: signups.filter((s) => s.identityId === r.id).sort((a, b) => PLATFORM_ORDER[a.platform] - PLATFORM_ORDER[b.platform])
  }))
}

export function getIdentity(id: number): Identity | undefined {
  return listIdentities().find((i) => i.id === id)
}

/** `makeProfileDir` and `makePassword` come from the main process (paths and encryption live there). */
export function addIdentity(n: NewIdentity, makeProfileDir: (id: number) => string, makePassword: () => string): number {
  // All or nothing: a failed password or profile step leaves no half-made entry behind.
  db.exec('BEGIN')
  try {
    const id = insertIdentity(n, makeProfileDir, makePassword)
    db.exec('COMMIT')
    return id
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

function insertIdentity(n: NewIdentity, makeProfileDir: (id: number) => string, makePassword: () => string): number {
  const res = db
    .prepare('INSERT INTO identities (group_id, name, username, email, first_name, last_name, birthday, bio) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(n.groupId, n.name.trim(), n.username.trim(), n.email.trim(), n.firstName.trim(), n.lastName.trim(), n.birthday.trim(), n.bio.trim())
  const id = Number(res.lastInsertRowid)
  db.prepare('UPDATE identities SET profile_dir = ? WHERE id = ?').run(makeProfileDir(id), id)
  for (const p of new Set(n.platforms)) addSignup(id, p, makePassword())
  return id
}

export function updateIdentity(id: number, patch: IdentityPatch): void {
  const map: Record<keyof IdentityPatch, string> = {
    groupId: 'group_id',
    name: 'name',
    username: 'username',
    email: 'email',
    firstName: 'first_name',
    lastName: 'last_name',
    birthday: 'birthday',
    bio: 'bio'
  }
  for (const [k, col] of Object.entries(map) as [keyof IdentityPatch, string][]) {
    const v = patch[k]
    if (v === undefined) continue
    db.prepare(`UPDATE identities SET ${col} = ? WHERE id = ?`).run(typeof v === 'string' ? v.trim() : v, id)
  }
}

export function removeIdentity(id: number): void {
  db.prepare('DELETE FROM identities WHERE id = ?').run(id)
}

export function addSignup(identityId: number, platform: Platform, passwordEnc: string): void {
  db.prepare('INSERT OR IGNORE INTO signups (identity_id, platform, password_enc) VALUES (?, ?, ?)').run(identityId, platform, passwordEnc)
}

export function removeSignup(id: number): void {
  db.prepare('DELETE FROM signups WHERE id = ?').run(id)
}

export function getSignup(id: number): (Signup & { passwordEnc: string }) | undefined {
  const r = db.prepare('SELECT * FROM signups WHERE id = ?').get(id) as unknown as SignupRow | undefined
  return r ? { ...toSignup(r), passwordEnc: r.password_enc } : undefined
}

export function setSignupStatus(id: number, status: SignupStatus, accountId?: number | null): void {
  if (accountId === undefined) db.prepare('UPDATE signups SET status = ? WHERE id = ?').run(status, id)
  else db.prepare('UPDATE signups SET status = ?, account_id = ? WHERE id = ?').run(status, accountId, id)
}

export function setSignupPassword(id: number, passwordEnc: string): void {
  db.prepare('UPDATE signups SET password_enc = ? WHERE id = ?').run(passwordEnc, id)
}
