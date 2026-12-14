export type Platform = 'youtube' | 'tiktok' | 'instagram'
/** What kind of post a video becomes on an account. */
export type PostKind = 'youtube_video' | 'youtube_short' | 'instagram_reel' | 'tiktok_video'

export const PLATFORMS: Platform[] = ['youtube', 'instagram', 'tiktok']

/** Colours a group can take. Names match the CSS palette. */
export type GroupColor = 'blue' | 'green' | 'orange' | 'red' | 'purple' | 'pink' | 'teal' | 'gray'
export const GROUP_COLORS: GroupColor[] = ['blue', 'green', 'orange', 'red', 'purple', 'pink', 'teal', 'gray']

export interface Group {
  id: number
  name: string
  color: GroupColor
  /**
   * Private groups keep every account in its own browser profile and show the
   * privacy checklist when an account is set up. "Anonymous" starts as one.
   */
  private: boolean
  sort: number
}

export interface Account {
  id: number
  platform: Platform
  name: string
  handle: string
  groupId: number
  enabled: boolean
  hashtags: string
  /** True once the account is signed in through the platform's official API. */
  connected: boolean
  /** Browser profile this account lives in, if it was set up through New accounts. */
  profileDir: string | null
}

export type VideoStatus = 'cleaning' | 'ready' | 'error'

export interface Video {
  id: number
  filename: string
  sourcePath: string
  cleanPath: string | null
  status: VideoStatus
  error: string | null
  durationSec: number | null
  width: number | null
  height: number | null
  /** Metadata tags found on the original file, e.g. "location", "make". */
  removedTags: string[]
  /** Tags still present after cleaning. Should be empty. */
  leftoverTags: string[]
  title: string
  captionYoutube: string
  captionInstagram: string
  captionTiktok: string
  addedAt: string
}

export type PostStatus = 'waiting' | 'scheduled' | 'posting' | 'confirmed' | 'failed' | 'needs_you'

export interface Post {
  id: number
  videoId: number
  accountId: number
  kind: PostKind
  caption: string
  status: PostStatus
  detail: string | null
  scheduledAt: string | null
  finishedAt: string | null
  url: string | null
  createdAt: string
  // joined for display
  filename: string
  accountName: string
  platform: Platform
  groupId: number
}

export interface Settings {
  watchFolder: string
  cleanFolder: string
  ntfyTopic: string
  /** Full path to chrome.exe. Found automatically; can be changed. */
  chromePath: string
  /** Folder of the autofill extension, for "Load unpacked" in Chrome. */
  extensionFolder: string
}

export interface NewAccount {
  platform: Platform
  name: string
  handle: string
  groupId: number
  hashtags: string
}

export interface VideoText {
  title: string
  captionYoutube: string
  captionInstagram: string
  captionTiktok: string
}

// ---------- new accounts (sign-up helper) ----------

/**
 * One brand or persona being set up, with the details it signs up with.
 * It gets one sign-up per platform. The app never submits a sign-up form:
 * it opens the page, fills the fields, and Jake checks them and clicks the button.
 */
export interface Identity {
  id: number
  groupId: number
  /** Display name, e.g. "Smith Landscaping". */
  name: string
  username: string
  email: string
  firstName: string
  lastName: string
  /** YYYY-MM-DD, or empty. */
  birthday: string
  bio: string
  /** Chrome profile folder used to sign up and later to post by hand. */
  profileDir: string
  createdAt: string
  signups: Signup[]
}

export type SignupStatus = 'todo' | 'opened' | 'done'

export interface Signup {
  id: number
  identityId: number
  platform: Platform
  status: SignupStatus
  /** The account made from this sign-up, once Jake marks it done. */
  accountId: number | null
  hasPassword: boolean
}

export interface NewIdentity {
  groupId: number
  name: string
  username: string
  email: string
  firstName: string
  lastName: string
  birthday: string
  bio: string
  platforms: Platform[]
}

export type IdentityPatch = Partial<Omit<NewIdentity, 'platforms'>>

export interface Api {
  listGroups(): Promise<Group[]>
  addGroup(name: string, color: GroupColor, isPrivate: boolean): Promise<number>
  updateGroup(id: number, patch: Partial<Pick<Group, 'name' | 'color' | 'private'>>): Promise<void>
  /** Moves the group's accounts and identities to `moveTo` first. */
  removeGroup(id: number, moveTo: number): Promise<void>
  reorderGroups(ids: number[]): Promise<void>

  listAccounts(): Promise<Account[]>
  addAccount(a: NewAccount): Promise<void>
  updateAccount(id: number, patch: Partial<NewAccount> & { enabled?: boolean }): Promise<void>
  removeAccount(id: number): Promise<void>
  /** Opens the account's home page in its own browser profile. */
  openAccount(id: number): Promise<string>

  listIdentities(): Promise<Identity[]>
  addIdentities(list: NewIdentity[]): Promise<void>
  updateIdentity(id: number, patch: IdentityPatch): Promise<void>
  removeIdentity(id: number): Promise<void>
  addSignup(identityId: number, platform: Platform): Promise<void>
  removeSignup(id: number): Promise<void>
  /** Opens the platform's sign-up page in the identity's browser profile and makes it the one the extension fills. */
  openSignup(id: number, step?: 'account' | 'channel'): Promise<string>
  /** Jake made the account. Adds it to Accounts. */
  finishSignup(id: number, handle: string): Promise<void>
  reopenSignup(id: number): Promise<void>
  getPassword(signupId: number): Promise<string>
  newPassword(signupId: number): Promise<string>
  copyText(text: string): Promise<void>
  /** Copies a password; it is wiped from the clipboard after 45 seconds. */
  copySecret(text: string): Promise<void>
  activeSignupId(): Promise<number | null>
  /** Sign-up id → when the extension last filled it (ms). */
  lastFilled(): Promise<Record<number, number>>

  listVideos(): Promise<Video[]>
  addVideoFiles(paths: string[]): Promise<void>
  pickVideoFiles(): Promise<void>
  saveVideoText(id: number, text: VideoText): Promise<void>
  removeVideo(id: number): Promise<void>
  retryClean(id: number): Promise<void>
  showInFolder(path: string): Promise<void>

  createPosts(videoId: number, accountIds: number[], youtubeAs: 'youtube_video' | 'youtube_short'): Promise<number>
  listPosts(): Promise<Post[]>
  removePost(id: number): Promise<void>
  clearFinishedPosts(): Promise<void>

  getSettings(): Promise<Settings>
  pickFolder(which: 'watchFolder' | 'cleanFolder'): Promise<Settings>
  pickChrome(): Promise<Settings>
  openExtensionFolder(): Promise<void>
  setNtfyTopic(topic: string): Promise<Settings>
  sendTestNotification(): Promise<string>

  pathForFile(file: File): string
  onChanged(cb: () => void): () => void
}
