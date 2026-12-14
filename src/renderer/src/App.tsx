import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Account, Group, Identity, Post, PostStatus, Settings, Video, VideoText } from '../../shared/types'
import { Dot, Empty, Icon, PLATFORM_NAME, PlatformTile } from './ui'
import { AccountsPage } from './Accounts'
import { NewAccountsPage } from './NewAccounts'

const api = window.api

export type Tab = 'queue' | 'board' | 'accounts' | 'new' | 'settings'

export interface Data {
  groups: Group[]
  accounts: Account[]
  identities: Identity[]
  videos: Video[]
  posts: Post[]
  settings: Settings
  filled: Record<number, number>
  setSettings: (s: Settings) => void
}

const STATUS: Record<PostStatus, { label: string; tone: string }> = {
  waiting: { label: 'Not sent', tone: 'warn' },
  scheduled: { label: 'Scheduled', tone: 'busy' },
  posting: { label: 'Posting', tone: 'busy' },
  confirmed: { label: 'Live', tone: 'ok' },
  failed: { label: 'Failed', tone: 'bad' },
  needs_you: { label: 'Needs you', tone: 'warn' }
}

const KIND_NAME: Record<Post['kind'], string> = {
  youtube_video: 'Video',
  youtube_short: 'Short',
  instagram_reel: 'Reel',
  tiktok_video: 'TikTok'
}

function useData(): Data {
  const [groups, setGroups] = useState<Group[]>([])
  const [accounts, setAccounts] = useState<Account[]>([])
  const [identities, setIdentities] = useState<Identity[]>([])
  const [videos, setVideos] = useState<Video[]>([])
  const [posts, setPosts] = useState<Post[]>([])
  const [filled, setFilled] = useState<Record<number, number>>({})
  const [settings, setSettings] = useState<Settings>({ watchFolder: '', cleanFolder: '', ntfyTopic: '', chromePath: '', extensionFolder: '' })

  const reload = useCallback(async () => {
    const [g, a, i, v, p, s, f] = await Promise.all([
      api.listGroups(),
      api.listAccounts(),
      api.listIdentities(),
      api.listVideos(),
      api.listPosts(),
      api.getSettings(),
      api.lastFilled()
    ])
    setGroups(g)
    setAccounts(a)
    setIdentities(i)
    setVideos(v)
    setPosts(p)
    setSettings(s)
    setFilled(f)
  }, [])

  useEffect(() => {
    void reload()
    return api.onChanged(() => void reload())
  }, [reload])

  return { groups, accounts, identities, videos, posts, settings, filled, setSettings }
}

export function App() {
  const data = useData()
  const [tab, setTab] = useState<Tab>('queue')
  const [groupFilter, setGroupFilter] = useState<number | null>(null)
  const failed = data.posts.filter((p) => p.status === 'failed').length
  const needsYou = data.posts.filter((p) => p.status === 'needs_you' || p.status === 'waiting').length
  const openSignups = data.identities.reduce((n, i) => n + i.signups.filter((s) => s.status !== 'done').length, 0)

  const go = (t: Tab, group: number | null = null) => {
    setTab(t)
    setGroupFilter(group)
  }

  const item = (t: Tab, icon: Parameters<typeof Icon>[0]['name'], label: string, badge?: number, bad?: boolean) => (
    <button type="button" className={`side-item ${tab === t && (t !== 'accounts' || groupFilter === null) ? 'on' : ''}`} onClick={() => go(t)}>
      <span className="side-icon">
        <Icon name={icon} />
      </span>
      <span className="grow">{label}</span>
      {!!badge && <span className={`badge ${bad ? 'bad' : ''}`}>{badge}</span>}
    </button>
  )

  return (
    <div className="shell">
      <aside className="side">
        <div className="side-drag" />
        <div className="brand">
          <span className="brand-mark">
            <Icon name="send" size={16} />
          </span>
          Publisher
        </div>
        <nav className="side-list" aria-label="Main">
          {item('queue', 'queue', 'Queue', data.videos.length)}
          {item('board', 'board', 'Status', failed || needsYou, failed > 0)}
          {item('accounts', 'people', 'Accounts', data.accounts.length)}
          {item('new', 'sparkle', 'New accounts', openSignups)}
        </nav>
        <div className="side-label">Groups</div>
        <nav className="side-list" aria-label="Groups">
          {data.groups.map((g) => (
            <button
              type="button"
              key={g.id}
              className={`side-item ${tab === 'accounts' && groupFilter === g.id ? 'on' : ''}`}
              onClick={() => go('accounts', g.id)}
            >
              <span className="side-icon">
                <Dot group={g} />
              </span>
              <span className="grow ellipsis">{g.name}</span>
              {g.private && (
                <span className="muted" title="Private group">
                  <Icon name="lock" size={13} />
                </span>
              )}
              <span className="side-count">{data.accounts.filter((a) => a.groupId === g.id).length}</span>
            </button>
          ))}
        </nav>
        <div className="grow" />
        <nav className="side-list">{item('settings', 'gear', 'Settings')}</nav>
      </aside>
      <main className="page">
        <div className="page-drag" />
        <div className="page-inner">
          {tab === 'queue' && <Queue data={data} go={go} />}
          {tab === 'board' && <Board data={data} />}
          {tab === 'accounts' && <AccountsPage data={data} groupFilter={groupFilter} setGroupFilter={setGroupFilter} go={go} />}
          {tab === 'new' && <NewAccountsPage data={data} go={go} />}
          {tab === 'settings' && <SettingsPage settings={data.settings} setSettings={data.setSettings} />}
        </div>
      </main>
    </div>
  )
}

// ---------------------------------------------------------------- queue

function Queue({ data, go }: { data: Data; go: (t: Tab) => void }) {
  const { videos, settings } = data
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [over, setOver] = useState(false)
  const selected = videos.find((v) => v.id === selectedId) ?? videos[0]

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setOver(false)
    const paths = [...e.dataTransfer.files].map((f) => api.pathForFile(f)).filter(Boolean)
    if (paths.length) void api.addVideoFiles(paths)
  }

  return (
    <>
      <header className="title-row">
        <div>
          <h1>Queue</h1>
          <p className="sub">
            {settings.watchFolder ? (
              <>Anything you export to <span className="mono">{settings.watchFolder}</span> shows up here, cleaned of location and device data.</>
            ) : (
              <>
                No watch folder yet.{' '}
                <button type="button" className="link" onClick={() => go('settings')}>
                  Choose one in Settings
                </button>
              </>
            )}
          </p>
        </div>
      </header>
      <div className="queue">
        <div>
          <div
            className={`drop ${over ? 'over' : ''}`}
            onDragOver={(e) => (e.preventDefault(), setOver(true))}
            onDragLeave={() => setOver(false)}
            onDrop={onDrop}
            onClick={() => void api.pickVideoFiles()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && void api.pickVideoFiles()}
          >
            <Icon name="plus" size={20} />
            <span>Drop a video, or click to choose</span>
          </div>
          <div className="list">
            {videos.map((v) => (
              <button type="button" key={v.id} className={`list-row tap ${selected?.id === v.id ? 'selected' : ''}`} onClick={() => setSelectedId(v.id)}>
                <span className="grow">
                  <span className="ellipsis block strong">{v.filename}</span>
                  <span className="row small muted gap6">
                    <VideoPill v={v} />
                    {v.durationSec !== null && <span>{fmtDuration(v.durationSec)}</span>}
                    {v.width && v.height && <span>{shapeOf(v)}</span>}
                  </span>
                </span>
                <span className="muted">
                  <Icon name="chevron" size={15} />
                </span>
              </button>
            ))}
          </div>
        </div>
        {selected ? (
          <VideoDetail key={selected.id} video={selected} data={data} go={go} />
        ) : (
          <div className="card">
            <Empty icon="queue" title="Nothing in the queue">
              Export from DaVinci into your watch folder, or drop a file on the left.
            </Empty>
          </div>
        )}
      </div>
    </>
  )
}

function VideoPill({ v }: { v: Video }) {
  if (v.status === 'cleaning') return <span className="pill busy">Cleaning</span>
  if (v.status === 'error') return <span className="pill bad">Failed</span>
  if (v.leftoverTags.length) return <span className="pill warn">Check metadata</span>
  return <span className="pill ok">Clean</span>
}

const fmtDuration = (s: number): string => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`
const shapeOf = (v: Video): string => (v.width! < v.height! ? 'Vertical' : v.width === v.height ? 'Square' : 'Wide')
/** YouTube treats a vertical or square video of up to 3 minutes as a Short. */
const looksLikeShort = (v: Video): boolean => !!v.width && !!v.height && v.width <= v.height && (v.durationSec ?? 999) <= 180

function VideoDetail({ video, data, go }: { video: Video; data: Data; go: (t: Tab) => void }) {
  const [text, setText] = useState<VideoText>({
    title: video.title,
    captionYoutube: video.captionYoutube,
    captionInstagram: video.captionInstagram,
    captionTiktok: video.captionTiktok
  })
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [youtubeAs, setYoutubeAs] = useState<'youtube_video' | 'youtube_short'>(looksLikeShort(video) ? 'youtube_short' : 'youtube_video')
  const [message, setMessage] = useState('')
  const usable = useMemo(() => data.accounts.filter((a) => a.enabled), [data.accounts])
  const anyYoutube = usable.some((a) => a.platform === 'youtube' && picked.has(a.id))

  const set = (k: keyof VideoText) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setText({ ...text, [k]: e.target.value })
  const save = () => void api.saveVideoText(video.id, text)
  const toggle = (id: number) => {
    const next = new Set(picked)
    if (!next.delete(id)) next.add(id)
    setPicked(next)
  }
  const send = async () => {
    await api.saveVideoText(video.id, text)
    const n = await api.createPosts(video.id, [...picked], youtubeAs)
    setPicked(new Set())
    setMessage(`${n} post${n === 1 ? '' : 's'} added to Status.`)
  }

  return (
    <div className="stack">
      <div className="card">
        <div className="row">
          <div className="grow">
            <div className="ellipsis strong big">{video.filename}</div>
            <div className="small muted ellipsis">{video.sourcePath}</div>
          </div>
          {video.cleanPath && (
            <button type="button" className="btn" onClick={() => void api.showInFolder(video.cleanPath!)}>
              <Icon name="folder" size={16} /> Show file
            </button>
          )}
          <button type="button" className="btn plain danger" onClick={() => void api.removeVideo(video.id)}>
            Remove
          </button>
        </div>
        {video.status === 'cleaning' && <p className="muted small">Removing location and device data…</p>}
        {video.status === 'error' && (
          <div className="banner bad">
            <span className="grow">Cleaning failed: {video.error}</span>
            <button type="button" className="btn" onClick={() => void api.retryClean(video.id)}>
              Try again
            </button>
          </div>
        )}
        {video.status === 'ready' && (
          <p className="small muted" style={{ marginBottom: 0 }}>
            {video.leftoverTags.length ? (
              <span className="warn-text">Still present after cleaning: {video.leftoverTags.join(', ')}</span>
            ) : video.removedTags.length ? (
              <>Removed {video.removedTags.join(', ')}. Nothing identifying is left.</>
            ) : (
              <>No identifying metadata found. The copy is clean.</>
            )}
          </p>
        )}
      </div>

      <section>
        <h2 className="section">Words</h2>
        <div className="card">
          <label className="field">
            <span>YouTube title</span>
            <input type="text" value={text.title} onChange={set('title')} onBlur={save} maxLength={100} />
          </label>
          <div className="three">
            <label className="field">
              <span>YouTube description</span>
              <textarea value={text.captionYoutube} onChange={set('captionYoutube')} onBlur={save} />
            </label>
            <label className="field">
              <span>Instagram caption</span>
              <textarea value={text.captionInstagram} onChange={set('captionInstagram')} onBlur={save} />
            </label>
            <label className="field">
              <span>TikTok caption</span>
              <textarea value={text.captionTiktok} onChange={set('captionTiktok')} onBlur={save} />
            </label>
          </div>
          <div className="footnote">Each account's saved hashtags are added to the end.</div>
        </div>
      </section>

      <section>
        <div className="row">
          <h2 className="section grow">Send to</h2>
          {usable.length > 0 && (
            <button type="button" className="link small" onClick={() => setPicked(picked.size === usable.length ? new Set() : new Set(usable.map((a) => a.id)))}>
              {picked.size === usable.length ? 'Clear all' : 'Select all'}
            </button>
          )}
        </div>
        {usable.length === 0 ? (
          <div className="card">
            <Empty icon="people" title="No accounts switched on">
              <button type="button" className="btn" onClick={() => go('accounts')}>
                Go to Accounts
              </button>
            </Empty>
          </div>
        ) : (
          data.groups.map((g) => {
            const list = usable.filter((a) => a.groupId === g.id)
            if (!list.length) return null
            const allOn = list.every((a) => picked.has(a.id))
            return (
              <div key={g.id} className="group-block">
                <div className="group-head">
                  <Dot group={g} />
                  <span className="grow">{g.name}</span>
                  <button
                    type="button"
                    className="link small"
                    onClick={() => {
                      const next = new Set(picked)
                      list.forEach((a) => (allOn ? next.delete(a.id) : next.add(a.id)))
                      setPicked(next)
                    }}
                  >
                    {allOn ? 'Clear' : 'Select group'}
                  </button>
                </div>
                <div className="list">
                  {list.map((a) => (
                    <label key={a.id} className="list-row tap">
                      <PlatformTile p={a.platform} size={28} />
                      <span className="grow">
                        <span className="block ellipsis">{a.name}</span>
                        <span className="small muted">{a.handle || PLATFORM_NAME[a.platform]}</span>
                      </span>
                      <input type="checkbox" className="check" checked={picked.has(a.id)} onChange={() => toggle(a.id)} aria-label={`Send to ${a.name} on ${PLATFORM_NAME[a.platform]}`} />
                    </label>
                  ))}
                </div>
              </div>
            )
          })
        )}

        {anyYoutube && (
          <div className="row wrap" style={{ margin: '14px 0' }}>
            <span className="muted">On YouTube, post as</span>
            <div className="seg">
              <button type="button" className={youtubeAs === 'youtube_short' ? 'on' : ''} onClick={() => setYoutubeAs('youtube_short')}>
                Short
              </button>
              <button type="button" className={youtubeAs === 'youtube_video' ? 'on' : ''} onClick={() => setYoutubeAs('youtube_video')}>
                Long video
              </button>
            </div>
            {youtubeAs === 'youtube_short' && !looksLikeShort(video) && video.status === 'ready' && (
              <span className="small warn-text">YouTube only treats vertical or square videos up to 3 minutes as Shorts.</span>
            )}
          </div>
        )}

        <div className="row" style={{ marginTop: 14 }}>
          <button type="button" className="btn primary big" disabled={video.status !== 'ready' || picked.size === 0} onClick={() => void send()}>
            <Icon name="send" size={16} /> Send to {picked.size || ''} account{picked.size === 1 ? '' : 's'}
          </button>
          {message && (
            <span className="small muted">
              {message}{' '}
              <button type="button" className="link" onClick={() => go('board')}>
                Open Status
              </button>
            </span>
          )}
        </div>
      </section>
    </div>
  )
}

// ---------------------------------------------------------------- status board

type BoardFilter = 'all' | 'attention' | 'failed' | 'live'

function Board({ data }: { data: Data }) {
  const { posts, groups } = data
  const [filter, setFilter] = useState<BoardFilter>('all')
  const tally = (s: PostStatus[]) => posts.filter((p) => s.includes(p.status)).length
  const shown = posts.filter((p) =>
    filter === 'all' ? true : filter === 'failed' ? p.status === 'failed' : filter === 'live' ? p.status === 'confirmed' : p.status === 'needs_you' || p.status === 'waiting'
  )
  const groupOf = (id: number) => groups.find((g) => g.id === id)

  return (
    <>
      <header className="title-row">
        <div>
          <h1>Status</h1>
          <p className="sub">Every post, one row each. A post only shows Live once the platform itself says so.</p>
        </div>
        {tally(['confirmed']) > 0 && (
          <button type="button" className="btn" onClick={() => void api.clearFinishedPosts()}>
            Clear live posts
          </button>
        )}
      </header>

      <div className="stats">
        <Stat n={tally(['confirmed'])} label="Live" tone="ok" />
        <Stat n={tally(['needs_you', 'waiting'])} label="Need you" tone="warn" />
        <Stat n={tally(['failed'])} label="Failed" tone="bad" />
        <Stat n={tally(['scheduled', 'posting'])} label="In progress" tone="busy" />
      </div>

      <div className="seg" style={{ margin: '18px 0 12px' }}>
        {(
          [
            ['all', 'All'],
            ['attention', 'Need you'],
            ['failed', 'Failed'],
            ['live', 'Live']
          ] as [BoardFilter, string][]
        ).map(([k, label]) => (
          <button type="button" key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
            {label}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div className="card">
          <Empty icon="board" title={posts.length ? 'Nothing here' : 'No posts yet'}>
            {posts.length ? 'Try another filter.' : 'Send a video from the Queue.'}
          </Empty>
        </div>
      ) : (
        <div className="list">
          {shown.map((p) => (
            <div key={p.id} className="list-row">
              <PlatformTile p={p.platform} />
              <span className="grow">
                <span className="row gap6">
                  <span className="strong ellipsis">{p.accountName}</span>
                  <span className="tag">{KIND_NAME[p.kind]}</span>
                  <span className="small muted row gap6">
                    <Dot group={groupOf(p.groupId)} />
                    {groupOf(p.groupId)?.name}
                  </span>
                </span>
                <span className="small muted block ellipsis">
                  {p.filename}
                  {p.detail ? ` · ${p.detail}` : ''}
                </span>
              </span>
              <span className={`pill ${STATUS[p.status].tone}`}>{STATUS[p.status].label}</span>
              <button type="button" className="icon-btn" aria-label="Remove from Status" onClick={() => void api.removePost(p.id)}>
                <Icon name="trash" size={16} />
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

function Stat({ n, label, tone }: { n: number; label: string; tone: string }) {
  return (
    <div className={`stat ${tone}`}>
      <div className="stat-n">{n}</div>
      <div className="stat-label">{label}</div>
    </div>
  )
}

// ---------------------------------------------------------------- settings

function SettingsPage({ settings, setSettings }: { settings: Settings; setSettings: (s: Settings) => void }) {
  const [testResult, setTestResult] = useState('')
  return (
    <>
      <header className="title-row">
        <div>
          <h1>Settings</h1>
          <p className="sub">Everything here stays on this PC.</p>
        </div>
      </header>

      <h2 className="section">Folders</h2>
      <div className="list">
        <div className="list-row">
          <span className="grow">
            <span className="block">Watch folder</span>
            <span className="small muted block ellipsis">{settings.watchFolder || 'Not chosen. Point DaVinci Resolve exports at this folder.'}</span>
          </span>
          <button type="button" className="btn" onClick={async () => setSettings(await api.pickFolder('watchFolder'))}>
            Choose
          </button>
        </div>
        <div className="list-row">
          <span className="grow">
            <span className="block">Cleaned copies</span>
            <span className="small muted block ellipsis">{settings.cleanFolder}</span>
          </span>
          <button type="button" className="btn" onClick={async () => setSettings(await api.pickFolder('cleanFolder'))}>
            Choose
          </button>
        </div>
      </div>

      <h2 className="section">New accounts</h2>
      <div className="list">
        <div className="list-row">
          <span className="grow">
            <span className="block">Chrome</span>
            <span className="small muted block ellipsis">{settings.chromePath || 'Not found. Choose chrome.exe.'}</span>
          </span>
          <button type="button" className="btn" onClick={async () => setSettings(await api.pickChrome())}>
            Choose
          </button>
        </div>
        <div className="list-row">
          <span className="grow">
            <span className="block">Autofill extension folder</span>
            <span className="small muted block ellipsis">{settings.extensionFolder}</span>
          </span>
          <button type="button" className="btn" onClick={() => void api.copyText(settings.extensionFolder)}>
            <Icon name="copy" size={15} /> Copy path
          </button>
          <button type="button" className="btn" onClick={() => void api.openExtensionFolder()}>
            Open
          </button>
        </div>
      </div>

      <h2 className="section">Phone alerts</h2>
      <div className="card">
        <p style={{ marginTop: 0 }}>
          Install the free <b>ntfy</b> app on your phone, tap +, and subscribe to the topic below. Your phone buzzes when something fails.
        </p>
        <div className="row">
          <input type="text" readOnly value={settings.ntfyTopic || 'No topic yet'} className="mono" />
          <button type="button" className="btn nowrap" onClick={async () => setSettings(await api.setNtfyTopic('new'))}>
            {settings.ntfyTopic ? 'New topic' : 'Create topic'}
          </button>
          <button type="button" className="btn nowrap" disabled={!settings.ntfyTopic} onClick={async () => setTestResult(await api.sendTestNotification())}>
            Send test
          </button>
        </div>
        <div className="footnote">
          The topic name works like a password, so keep it to yourself. Alerts never mention an account or a file name. {testResult}
        </div>
      </div>
    </>
  )
}

