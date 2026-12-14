import { app, BrowserWindow, dialog, ipcMain, nativeTheme, safeStorage, shell } from 'electron'
import { watch, type FSWatcher } from 'chokidar'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, statSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import * as db from './db'
import { cleanVideo, VIDEO_EXTS } from './clean'
import * as signup from './signup'
import type { GroupColor, IdentityPatch, NewAccount, NewIdentity, Platform, PostKind, PostStatus, Settings, VideoText } from '../shared/types'

let win: BrowserWindow | null = null
let watcher: FSWatcher | null = null

const changed = (): void => win?.webContents.send('changed')

// ---------- phone alerts (ntfy) ----------

/**
 * Sends a push to the ntfy app on Jake's phone. The message never names an
 * account or a file, because ntfy.sh is a public relay and the topic is the only lock.
 */
async function notify(title: string, message: string): Promise<string> {
  const topic = db.getSetting('ntfyTopic')
  if (!topic) return 'No phone alert topic is set'
  try {
    const res = await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, {
      method: 'POST',
      headers: { Title: title, Priority: 'high', Tags: 'warning' },
      body: message
    })
    return res.ok ? 'Sent' : `ntfy answered ${res.status}`
  } catch (e) {
    return `Could not reach ntfy: ${(e as Error).message}`
  }
}

// ---------- cleaning queue (one file at a time) ----------

const cleanQueue: number[] = []
let cleaning = false

function enqueueClean(id: number): void {
  if (!cleanQueue.includes(id)) cleanQueue.push(id)
  void drainCleanQueue()
}

async function drainCleanQueue(): Promise<void> {
  if (cleaning) return
  cleaning = true
  try {
    for (let id = cleanQueue.shift(); id !== undefined; id = cleanQueue.shift()) {
      const video = db.getVideo(id)
      if (!video) continue
      try {
        const r = await cleanVideo(video.sourcePath, db.getSetting('cleanFolder'))
        db.markVideoReady(id, r)
        if (r.leftoverTags.length) void notify('Publisher: check a video', 'A video still has metadata after cleaning. Open the publisher.')
      } catch (e) {
        db.markVideoError(id, (e as Error).message)
        void notify('Publisher: a video failed', 'A video could not be cleaned. Open the publisher.')
      }
      changed()
    }
  } finally {
    cleaning = false
  }
}

function addVideoFile(path: string): void {
  if (!VIDEO_EXTS.has(extname(path).toLowerCase())) return
  let mtime: number
  try {
    mtime = statSync(path).mtimeMs
  } catch {
    return
  }
  const filename = basename(path)
  const id = db.insertVideo(filename, path, mtime, basename(filename, extname(filename)))
  if (id === null) return // already in the queue
  changed()
  enqueueClean(id)
}

// ---------- watch folder ----------

function startWatcher(): void {
  void watcher?.close()
  watcher = null
  const folder = db.getSetting('watchFolder')
  if (!folder || !existsSync(folder)) return
  watcher = watch(folder, {
    depth: 0,
    ignoreInitial: false,
    // DaVinci writes the file over many seconds. Wait until it stops growing.
    awaitWriteFinish: { stabilityThreshold: 4000, pollInterval: 500 }
  })
  watcher.on('add', (p) => addVideoFile(p))
  watcher.on('error', (e) => console.error('watch folder error', e))
}

// ---------- posts ----------

function withHashtags(caption: string, hashtags: string): string {
  return [caption.trim(), hashtags.trim()].filter(Boolean).join('\n\n')
}

function createPosts(videoId: number, accountIds: number[], youtubeAs: 'youtube_video' | 'youtube_short'): number {
  const video = db.getVideo(videoId)
  if (!video || video.status !== 'ready') throw new Error('This video is not ready yet')
  let made = 0
  for (const accountId of accountIds) {
    const account = db.getAccount(accountId)
    if (!account || !account.enabled) continue
    let kind: PostKind
    let caption: string
    let status: PostStatus = 'waiting'
    let detail = 'This account is not connected yet, so nothing was sent'
    if (account.platform === 'youtube') {
      kind = youtubeAs
      caption = withHashtags(video.captionYoutube, account.hashtags)
    } else if (account.platform === 'instagram') {
      kind = 'instagram_reel'
      caption = withHashtags(video.captionInstagram, account.hashtags)
    } else {
      kind = 'tiktok_video'
      caption = withHashtags(video.captionTiktok, account.hashtags)
      status = 'needs_you'
      detail = 'TikTok is posted by hand. The helper that opens the upload page is not built yet'
    }
    db.insertPost({ videoId, accountId, kind, caption, status, detail })
    made++
  }
  changed()
  return made
}

// ---------- window + wiring ----------

/** Matches the app's background so the window buttons blend in, in light and dark mode. */
function windowColors(): { bg: string; ink: string } {
  return nativeTheme.shouldUseDarkColors ? { bg: '#000000', ink: '#f5f5f7' } : { bg: '#f2f2f7', ink: '#1d1d1f' }
}

nativeTheme.on('updated', () => {
  const c = windowColors()
  win?.setBackgroundColor(c.bg)
  win?.setTitleBarOverlay?.({ color: c.bg, symbolColor: c.ink, height: 40 })
})

function settings(): Settings {
  return { ...db.getSettings(), chromePath: signup.findChrome(), extensionFolder: signup.extensionFolder() }
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 960,
    minHeight: 620,
    backgroundColor: windowColors().bg,
    title: 'Publisher',
    autoHideMenuBar: true,
    // Clean, iOS-like window: no title bar, just the native window buttons on top of the app.
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: windowColors().bg, symbolColor: windowColors().ink, height: 40 },
    webPreferences: { preload: join(__dirname, '../preload/index.js'), contextIsolation: true, sandbox: false }
  })
  // Links never open inside the app window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
  win.on('closed', () => (win = null))
}

function handle<A extends unknown[], R>(channel: string, fn: (...args: A) => R | Promise<R>): void {
  ipcMain.handle(channel, (_e, ...args) => fn(...(args as A)))
}

function wire(): void {
  handle('listGroups', () => db.listGroups())
  handle('addGroup', (name: string, color: GroupColor, isPrivate: boolean) => {
    const id = db.addGroup(name, color, isPrivate)
    changed()
    return id
  })
  handle('updateGroup', (id: number, patch: Parameters<typeof db.updateGroup>[1]) => (db.updateGroup(id, patch), changed()))
  handle('removeGroup', (id: number, moveTo: number) => (db.removeGroup(id, moveTo), changed()))
  handle('reorderGroups', (ids: number[]) => (db.reorderGroups(ids), changed()))

  handle('listAccounts', () => db.listAccounts())
  handle('addAccount', (a: NewAccount) => (db.addAccount(a), changed()))
  handle('openAccount', (id: number) => {
    const a = db.getAccount(id)
    if (!a) throw new Error('That account no longer exists')
    return signup.openAccountHome(a)
  })

  handle('listIdentities', () => db.listIdentities())
  handle('addIdentities', (list: NewIdentity[]) => {
    for (const n of list) {
      if (!n.name.trim()) continue
      db.addIdentity(n, (id) => signup.profileDirFor(id, n.groupId), signup.newEncryptedPassword)
    }
    changed()
  })
  handle('updateIdentity', (id: number, patch: IdentityPatch) => (db.updateIdentity(id, patch), changed()))
  handle('removeIdentity', (id: number) => (db.removeIdentity(id), changed()))
  handle('addSignup', (identityId: number, platform: Platform) => (db.addSignup(identityId, platform, signup.newEncryptedPassword()), changed()))
  handle('removeSignup', (id: number) => (db.removeSignup(id), changed()))
  handle('openSignup', (id: number, step?: signup.SignupStep) => {
    const msg = signup.openSignup(id, step)
    changed()
    return msg
  })
  handle('finishSignup', (id: number, handleText: string) => {
    const s = db.getSignup(id)
    const identity = s && db.getIdentity(s.identityId)
    if (!s || !identity) throw new Error('That sign-up no longer exists')
    if (s.status === 'done' && s.accountId) return
    const handleClean = handleText.trim() || (identity.username ? `@${identity.username.replace(/^@/, '')}` : '')
    const accountId = db.addAccount({ platform: s.platform, name: identity.name, handle: handleClean, groupId: identity.groupId, hashtags: '', profileDir: identity.profileDir })
    db.setSignupStatus(id, 'done', accountId)
    changed()
  })
  handle('reopenSignup', (id: number) => {
    const s = db.getSignup(id)
    if (!s) return
    if (s.accountId) db.removeAccount(s.accountId)
    db.setSignupStatus(id, 'opened', null)
    changed()
  })
  handle('getPassword', (id: number) => signup.decrypt(db.getSignup(id)?.passwordEnc ?? ''))
  handle('newPassword', (id: number) => {
    const plain = signup.generatePassword()
    db.setSignupPassword(id, signup.encrypt(plain))
    changed()
    return plain
  })
  handle('copyText', (text: string) => signup.copy(text, false))
  handle('copySecret', (text: string) => signup.copy(text, true))
  handle('activeSignupId', () => signup.activeSignupId())
  handle('lastFilled', () => Object.fromEntries(signup.lastFilled))
  handle('updateAccount', (id: number, patch: Partial<NewAccount> & { enabled?: boolean }) => (db.updateAccount(id, patch), changed()))
  handle('removeAccount', (id: number) => (db.removeAccount(id), changed()))

  handle('listVideos', () => db.listVideos())
  handle('addVideoFiles', (paths: string[]) => paths.forEach(addVideoFile))
  handle('pickVideoFiles', async () => {
    const r = await dialog.showOpenDialog(win!, {
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Videos', extensions: [...VIDEO_EXTS].map((e) => e.slice(1)) }]
    })
    r.filePaths.forEach(addVideoFile)
  })
  handle('saveVideoText', (id: number, text: VideoText) => db.saveVideoText(id, text))
  handle('removeVideo', (id: number) => (db.removeVideo(id), changed()))
  handle('retryClean', (id: number) => (db.markVideoCleaning(id), changed(), enqueueClean(id)))
  handle('showInFolder', (path: string) => shell.showItemInFolder(path))

  handle('createPosts', createPosts)
  handle('listPosts', () => db.listPosts())
  handle('removePost', (id: number) => (db.removePost(id), changed()))
  handle('clearFinishedPosts', () => (db.clearFinishedPosts(), changed()))

  handle('getSettings', () => settings())
  handle('pickChrome', async (): Promise<Settings> => {
    const r = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters: [{ name: 'Chrome', extensions: ['exe'] }] })
    if (r.filePaths[0]) db.setSetting('chromePath', r.filePaths[0])
    return settings()
  })
  handle('openExtensionFolder', () => void shell.openPath(signup.extensionFolder()))
  handle('pickFolder', async (which: 'watchFolder' | 'cleanFolder'): Promise<Settings> => {
    const r = await dialog.showOpenDialog(win!, { properties: ['openDirectory', 'createDirectory'] })
    if (r.filePaths[0]) {
      db.setSetting(which, r.filePaths[0])
      if (which === 'watchFolder') startWatcher()
    }
    return settings()
  })
  handle('setNtfyTopic', (topic: string): Settings => {
    const clean = topic.trim().replace(/[^A-Za-z0-9_-]/g, '')
    db.setSetting('ntfyTopic', clean === 'new' ? `pub-${randomBytes(12).toString('hex')}` : clean)
    return settings()
  })
  handle('sendTestNotification', () => notify('Publisher: test', 'Phone alerts are working.'))
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore()
    win?.focus()
  })
  void app.whenReady().then(() => {
    // Tests point the app at a throwaway folder so they never touch real data.
    const testDir = process.env.PUBLISHER_TEST_DIR
    if (testDir) app.setPath('userData', testDir)
    // Test runs on Linux have no keyring. Real use on Windows always uses Windows' own encryption.
    if (testDir && process.platform === 'linux') safeStorage.setUsePlainTextEncryption?.(true)
    const dataDir = app.getPath('userData')
    mkdirSync(dataDir, { recursive: true })
    db.openDb(join(dataDir, 'publisher.db'))
    if (!db.getSetting('cleanFolder')) db.setSetting('cleanFolder', testDir ? join(testDir, 'Cleaned') : join(app.getPath('videos'), 'Publisher', 'Cleaned'))
    wire()
    signup.startLocalLink(changed)
    createWindow()
    startWatcher()
    // Anything interrupted mid-clean last time gets done again.
    db.stuckCleaningIds().forEach(enqueueClean)
  })
  app.on('window-all-closed', () => {
    void watcher?.close()
    signup.stopLocalLink()
    app.quit()
  })
}
