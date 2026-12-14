import { useEffect, useState } from 'react'
import { PLATFORMS, type Group, type Identity, type NewIdentity, type Platform, type Signup } from '../../shared/types'
import type { Data, Tab } from './App'
import { ago, Dot, Empty, Icon, PLATFORM_NAME, PlatformTile, Sheet } from './ui'

const api = window.api

type Filter = 'active' | 'done' | 'all'

const store = {
  get<T>(key: string, fallback: T): T {
    try {
      const v = localStorage.getItem(key)
      return v === null ? fallback : (JSON.parse(v) as T)
    } catch {
      return fallback
    }
  },
  set(key: string, v: unknown): void {
    try {
      localStorage.setItem(key, JSON.stringify(v))
    } catch {
      /* storage can be unavailable; the app still works */
    }
  }
}

/** Turns "Smith Landscaping" into "smithlandscaping". Letters, numbers, dots and underscores only. */
export const toUsername = (name: string): string =>
  name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9._ ]/g, '')
    .trim()
    .replace(/\s+/g, '')
    .slice(0, 30)

const done = (i: Identity) => i.signups.length > 0 && i.signups.every((s) => s.status === 'done')

export function NewAccountsPage({ data, go }: { data: Data; go: (t: Tab) => void }) {
  const [filter, setFilter] = useState<Filter>('active')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Identity | null>(null)
  const [showSetup, setShowSetup] = useState(() => !store.get('extensionSetupDone', false))
  const [, tick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000) // keeps "filled 2 min ago" fresh
    return () => clearInterval(t)
  }, [])

  const list = data.identities.filter((i) => (filter === 'all' ? true : filter === 'done' ? done(i) : !done(i)))
  const activeCount = data.identities.filter((i) => !done(i)).length

  return (
    <>
      <header className="title-row">
        <div>
          <h1>New accounts</h1>
          <p className="sub">Set up as many as you like. Publisher opens each sign-up page and fills it in; you check it and click Sign up yourself.</p>
        </div>
        <div className="row">
          {!showSetup && (
            <button type="button" className="btn" onClick={() => setShowSetup(true)}>
              Extension setup
            </button>
          )}
          <button type="button" className="btn primary" onClick={() => setAdding(true)}>
            <Icon name="plus" size={15} /> Add accounts
          </button>
        </div>
      </header>

      {showSetup && (
        <ExtensionSetup
          folder={data.settings.extensionFolder}
          chromeMissing={!data.settings.chromePath}
          go={go}
          onDone={() => {
            store.set('extensionSetupDone', true)
            setShowSetup(false)
          }}
        />
      )}

      <div className="seg" style={{ margin: '4px 0 16px' }}>
        {(
          [
            ['active', `In progress${activeCount ? ` (${activeCount})` : ''}`],
            ['done', 'Done'],
            ['all', 'All']
          ] as [Filter, string][]
        ).map(([k, label]) => (
          <button type="button" key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
            {label}
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <div className="card">
          <Empty icon="sparkle" title={data.identities.length ? 'Nothing here' : 'No accounts being set up'}>
            {data.identities.length ? (
              'Try another filter.'
            ) : (
              <>
                <div>Add a few at once: give each a name, pick the platforms, and Publisher lines up every sign-up.</div>
                <button type="button" className="btn primary" style={{ marginTop: 12 }} onClick={() => setAdding(true)}>
                  Add accounts
                </button>
              </>
            )}
          </Empty>
        </div>
      ) : (
        <div className="stack">
          {list.map((i) => (
            <IdentityCard key={i.id} identity={i} data={data} onEdit={() => setEditing(i)} />
          ))}
        </div>
      )}

      {adding && <BatchSheet groups={data.groups} onClose={() => setAdding(false)} />}
      {editing && <EditIdentitySheet identity={editing} groups={data.groups} onClose={() => setEditing(null)} />}
    </>
  )
}

// ---------------------------------------------------------------- extension setup

function ExtensionSetup({ folder, chromeMissing, go, onDone }: { folder: string; chromeMissing: boolean; go: (t: Tab) => void; onDone: () => void }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="card setup">
      <div className="row">
        <span className="setup-icon">
          <Icon name="bolt" size={18} />
        </span>
        <div className="grow strong">Add the autofill extension to Chrome</div>
        <button type="button" className="link small" onClick={onDone}>
          Done, hide this
        </button>
      </div>
      {chromeMissing && (
        <div className="banner warn">
          <span className="grow">Chrome wasn't found on this PC.</span>
          <button type="button" className="btn" onClick={() => go('settings')}>
            Choose Chrome
          </button>
        </div>
      )}
      <ol className="steps">
        <li>
          Click <b>Open sign-up</b> on any account below. Chrome opens in that account's own window.
        </li>
        <li>
          In that window, go to <span className="mono">chrome://extensions</span> and turn on <b>Developer mode</b> (top right).
        </li>
        <li>
          Click <b>Load unpacked</b> and choose this folder:{' '}
          <button
            type="button"
            className="chip"
            onClick={() => {
              void api.copyText(folder)
              setCopied(true)
            }}
          >
            <span className="mono ellipsis" style={{ maxWidth: 360 }}>
              {folder}
            </span>
            <Icon name={copied ? 'check' : 'copy'} size={14} />
          </button>
        </li>
        <li>
          A blue <b>Fill from Publisher</b> button now shows on sign-up pages. It fills the boxes and never clicks Sign up.
        </li>
      </ol>
      <div className="footnote">
        Groups that aren't private share one Chrome window, so you do this once. Private groups give every account a fresh window, so do steps 2 and 3 once in each.
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- one identity

const CHECKLIST = [
  'Email made for this account only',
  'No personal phone number (skip it where the platform allows)',
  'Contact syncing never allowed',
  '"Suggest your account to others" turned off',
  'Not linked to any of your personal accounts'
]

function IdentityCard({ identity: i, data, onEdit }: { identity: Identity; data: Data; onEdit: () => void }) {
  const group = data.groups.find((g) => g.id === i.groupId)
  const missing = PLATFORMS.filter((p) => !i.signups.some((s) => s.platform === p))
  const [checks, setChecks] = useState<boolean[]>(() => store.get(`checklist-${i.id}`, CHECKLIST.map(() => false)))
  const doneCount = i.signups.filter((s) => s.status === 'done').length

  return (
    <div className="card identity">
      <div className="row">
        <div className="avatar" data-color={group?.color ?? 'gray'}>
          {i.name.slice(0, 1).toUpperCase()}
        </div>
        <div className="grow">
          <div className="row gap6">
            <span className="strong big ellipsis">{i.name}</span>
            {group && (
              <span className="tag">
                <Dot group={group} /> {group.name}
                {group.private && <Icon name="lock" size={11} />}
              </span>
            )}
          </div>
          <div className="small muted">
            {doneCount} of {i.signups.length} made
          </div>
        </div>
        <button type="button" className="btn" onClick={onEdit}>
          <Icon name="edit" size={15} /> Edit
        </button>
        <button
          type="button"
          className="icon-btn danger"
          aria-label={`Remove ${i.name}`}
          onClick={() =>
            confirm(`Remove ${i.name} from New accounts? Accounts already made stay in Accounts. The saved passwords for it are deleted.`) &&
            void api.removeIdentity(i.id)
          }
        >
          <Icon name="trash" size={16} />
        </button>
      </div>

      <div className="chips">
        <CopyChip label="Username" value={i.username} />
        <CopyChip label="Email" value={i.email} />
        {(i.firstName || i.lastName) && <CopyChip label="Name" value={`${i.firstName} ${i.lastName}`.trim()} />}
        <CopyChip label="Birthday" value={i.birthday} />
        {i.bio && <CopyChip label="Bio" value={i.bio} />}
      </div>

      <div className="list inset">
        {i.signups.map((s) => (
          <SignupRow key={s.id} s={s} identity={i} isPrivate={!!group?.private} filledAt={data.filled[s.id]} />
        ))}
      </div>

      {missing.length > 0 && (
        <div className="row gap6 small" style={{ marginTop: 10 }}>
          <span className="muted">Add:</span>
          {missing.map((p) => (
            <button type="button" key={p} className="chip" onClick={() => void api.addSignup(i.id, p)}>
              <Icon name="plus" size={12} /> {PLATFORM_NAME[p]}
            </button>
          ))}
        </div>
      )}

      {group?.private && (
        <details className="checklist">
          <summary>
            Privacy checklist <span className="muted">· {checks.filter(Boolean).length} of {CHECKLIST.length}</span>
          </summary>
          {CHECKLIST.map((c, n) => (
            <label key={c} className="check-row">
              <input
                type="checkbox"
                className="check"
                checked={!!checks[n]}
                onChange={() => {
                  const next = checks.map((v, k) => (k === n ? !v : v))
                  setChecks(next)
                  store.set(`checklist-${i.id}`, next)
                }}
              />
              {c}
            </label>
          ))}
        </details>
      )}
    </div>
  )
}

function CopyChip({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false)
  if (!value) return <span className="chip empty-chip">{label}: not set</span>
  return (
    <button
      type="button"
      className="chip"
      title={`Copy ${label.toLowerCase()}`}
      onClick={() => {
        void api.copyText(value)
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }}
    >
      <span className="muted">{label}</span>
      <span className="ellipsis" style={{ maxWidth: 240 }}>
        {value}
      </span>
      <Icon name={copied ? 'check' : 'copy'} size={13} />
    </button>
  )
}

function SignupRow({ s, identity, isPrivate, filledAt }: { s: Signup; identity: Identity; isPrivate: boolean; filledAt?: number }) {
  const [finishing, setFinishing] = useState(false)
  const [handle, setHandle] = useState(identity.username ? `@${identity.username.replace(/^@/, '')}` : '')
  const [msg, setMsg] = useState('')
  const open = async (step?: 'account' | 'channel') => {
    try {
      setMsg(await api.openSignup(s.id, step))
    } catch (e) {
      setMsg((e as Error).message)
    }
  }

  const status =
    s.status === 'done' ? (
      <span className="pill ok">Made</span>
    ) : filledAt ? (
      <span className="pill busy">Filled {ago(filledAt)}</span>
    ) : s.status === 'opened' ? (
      <span className="pill warn">Opened</span>
    ) : (
      <span className="pill">Not started</span>
    )

  return (
    <div className="list-row signup">
      <PlatformTile p={s.platform} size={28} />
      <span className="nogrow" style={{ width: 120 }}>
        <span className="block strong">{PLATFORM_NAME[s.platform]}</span>
        {status}
      </span>
      <PasswordChip signupId={s.id} has={s.hasPassword} />
      <span className="grow" />
      {s.status === 'done' ? (
        <button
          type="button"
          className="link small"
          onClick={() => confirm(`Undo? ${identity.name} on ${PLATFORM_NAME[s.platform]} goes back to In progress and is taken out of Accounts. The real account isn't touched.`) && void api.reopenSignup(s.id)}
        >
          Undo
        </button>
      ) : finishing ? (
        <span className="row gap6">
          <input type="text" className="inline-input" style={{ width: 170 }} value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="@handle it ended up with" aria-label="Final handle" />
          <button
            type="button"
            className="btn primary"
            onClick={async () => {
              await api.finishSignup(s.id, handle)
              setFinishing(false)
            }}
          >
            Add to Accounts
          </button>
          <button type="button" className="btn plain" onClick={() => setFinishing(false)}>
            Cancel
          </button>
        </span>
      ) : (
        <span className="row gap6">
          {s.platform === 'youtube' ? (
            <>
              {isPrivate && (
                <button type="button" className="btn" onClick={() => void open('account')} title="A YouTube channel needs a Google account. Private accounts get their own.">
                  1 · Google account
                </button>
              )}
              <button type="button" className="btn" onClick={() => void open('channel')}>
                {isPrivate ? '2 · Create channel' : 'Create channel'}
              </button>
            </>
          ) : (
            <button type="button" className="btn" onClick={() => void open()}>
              <Icon name="open" size={15} /> Open sign-up
            </button>
          )}
          <button type="button" className="btn primary" onClick={() => setFinishing(true)}>
            <Icon name="check" size={15} /> I made it
          </button>
        </span>
      )}
      {msg && s.status !== 'done' && <div className="signup-msg small muted">{msg}</div>}
    </div>
  )
}

function PasswordChip({ signupId, has }: { signupId: number; has: boolean }) {
  const [shown, setShown] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  if (!has) return null
  return (
    <span className="pw">
      <Icon name="lock" size={13} />
      <span className="mono">{shown ?? '••••••••••••'}</span>
      <button type="button" className="icon-btn sm" aria-label={shown ? 'Hide password' : 'Show password'} onClick={async () => setShown(shown ? null : await api.getPassword(signupId))}>
        <Icon name={shown ? 'eyeOff' : 'eye'} size={14} />
      </button>
      <button
        type="button"
        className="icon-btn sm"
        aria-label="Copy password"
        title="Copy. It's wiped from the clipboard after 45 seconds."
        onClick={async () => {
          await api.copySecret(await api.getPassword(signupId))
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        }}
      >
        <Icon name={copied ? 'check' : 'copy'} size={14} />
      </button>
      <button
        type="button"
        className="icon-btn sm"
        aria-label="New password"
        title="Make a new password (only before you sign up)"
        onClick={async () => {
          if (!confirm('Make a new password for this sign-up? Only do this if you haven\'t signed up with the old one.')) return
          const p = await api.newPassword(signupId)
          if (shown) setShown(p)
        }}
      >
        <Icon name="refresh" size={14} />
      </button>
    </span>
  )
}

// ---------------------------------------------------------------- adding a batch

interface Row {
  name: string
  username: string
  email: string
  usernameTouched: boolean
  emailTouched: boolean
}

const blankRow = (): Row => ({ name: '', username: '', email: '', usernameTouched: false, emailTouched: false })

function BatchSheet({ groups, onClose }: { groups: Group[]; onClose: () => void }) {
  const [groupId, setGroupId] = useState<number>(() => store.get('batchGroup', groups[0]?.id ?? 0))
  const [platforms, setPlatforms] = useState<Platform[]>(() => store.get('batchPlatforms', PLATFORMS))
  const [rows, setRows] = useState<Row[]>(() => [blankRow(), blankRow(), blankRow()])
  const [emailPattern, setEmailPattern] = useState<string>(() => store.get('emailPattern', ''))
  const [birthday, setBirthday] = useState('')
  const [bio, setBio] = useState('')
  const [busy, setBusy] = useState(false)
  const group = groups.find((g) => g.id === groupId)

  const emailFor = (username: string) => (emailPattern.includes('{username}') && username ? emailPattern.replaceAll('{username}', username) : '')
  const setCount = (n: number) => {
    const count = Math.max(1, Math.floor(n) || 1)
    setRows(count > rows.length ? [...rows, ...Array.from({ length: count - rows.length }, blankRow)] : rows.slice(0, count))
  }
  const update = (k: number, patch: Partial<Row>) =>
    setRows(
      rows.map((r, n) => {
        if (n !== k) return r
        const next = { ...r, ...patch }
        if (patch.name !== undefined && !next.usernameTouched) next.username = toUsername(patch.name)
        if (!next.emailTouched) next.email = emailFor(next.username)
        return next
      })
    )
  useEffect(() => {
    setRows((rs) => rs.map((r) => (r.emailTouched ? r : { ...r, email: emailFor(r.username) })))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emailPattern])

  const ready = rows.filter((r) => r.name.trim())
  const total = ready.length * platforms.length
  const create = async () => {
    if (!ready.length || !platforms.length) return
    setBusy(true)
    store.set('batchGroup', groupId)
    store.set('batchPlatforms', platforms)
    store.set('emailPattern', emailPattern)
    const list: NewIdentity[] = ready.map((r) => ({
      groupId,
      name: r.name,
      username: r.username,
      email: r.email,
      firstName: '',
      lastName: '',
      birthday,
      bio,
      platforms
    }))
    await api.addIdentities(list)
    onClose()
  }

  return (
    <Sheet
      title="Add accounts"
      wide
      onClose={onClose}
      footer={
        <>
          <span className="grow small muted">
            {total ? `${ready.length} name${ready.length === 1 ? '' : 's'} × ${platforms.length} platform${platforms.length === 1 ? '' : 's'} = ${total} sign-up${total === 1 ? '' : 's'}` : 'Give at least one a name.'}
          </span>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn primary" disabled={!total || busy} onClick={() => void create()}>
            Set up {total || ''} sign-up{total === 1 ? '' : 's'}
          </button>
        </>
      }
    >
      <div className="two">
        <label className="field">
          <span>Group</span>
          <select value={groupId} onChange={(e) => setGroupId(Number(e.target.value))}>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
                {g.private ? ' (private)' : ''}
              </option>
            ))}
          </select>
        </label>
        <div className="field">
          <span>Platforms</span>
          <div className="seg full">
            {PLATFORMS.map((p) => (
              <button
                type="button"
                key={p}
                className={platforms.includes(p) ? 'on' : ''}
                aria-pressed={platforms.includes(p)}
                onClick={() => setPlatforms(platforms.includes(p) ? platforms.filter((x) => x !== p) : PLATFORMS.filter((x) => x === p || platforms.includes(x)))}
              >
                {platforms.includes(p) && <Icon name="check" size={13} />} {PLATFORM_NAME[p]}
              </button>
            ))}
          </div>
        </div>
      </div>
      {group?.private && (
        <div className="banner info small">
          <Icon name="lock" size={14} />
          <span>Private group: each one gets its own Chrome window and the privacy checklist. Give each its own email, not a variation of your personal one.</span>
        </div>
      )}

      <div className="row" style={{ alignItems: 'flex-end', marginTop: 6 }}>
        <div className="field" style={{ marginBottom: 0 }}>
          <span>How many</span>
          <div className="stepper">
            <button type="button" aria-label="One fewer" onClick={() => setCount(rows.length - 1)}>
              −
            </button>
            <input type="number" min={1} value={rows.length} onChange={(e) => setCount(Number(e.target.value))} aria-label="How many accounts" />
            <button type="button" aria-label="One more" onClick={() => setCount(rows.length + 1)}>
              +
            </button>
          </div>
        </div>
        <label className="field grow" style={{ marginBottom: 0 }}>
          <span>Email pattern (optional)</span>
          <input type="text" value={emailPattern} onChange={(e) => setEmailPattern(e.target.value)} placeholder="studio+{username}@gmail.com" />
        </label>
      </div>
      <div className="footnote">{'{username}'} is swapped for each account's username. Leave it blank to type emails yourself.</div>

      <div className="batch">
        <div className="batch-head">
          <span>#</span>
          <span>Name</span>
          <span>Username</span>
          <span>Email</span>
        </div>
        {rows.map((r, k) => (
          <div className="batch-row" key={k}>
            <span className="muted">{k + 1}</span>
            <input type="text" value={r.name} onChange={(e) => update(k, { name: e.target.value })} placeholder={k === 0 ? 'Minecraft Clips Daily' : 'Name'} aria-label={`Name ${k + 1}`} />
            <input type="text" value={r.username} onChange={(e) => update(k, { username: e.target.value.replace(/\s/g, ''), usernameTouched: true })} placeholder="username" aria-label={`Username ${k + 1}`} />
            <input type="text" value={r.email} onChange={(e) => update(k, { email: e.target.value, emailTouched: true })} placeholder="email" aria-label={`Email ${k + 1}`} />
          </div>
        ))}
      </div>

      <div className="two" style={{ marginTop: 14 }}>
        <label className="field">
          <span>Birthday (for all, optional)</span>
          <input type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)} />
        </label>
        <label className="field">
          <span>Bio (for all, optional)</span>
          <input type="text" value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Daily clips from…" />
        </label>
      </div>
      <div className="footnote">Each sign-up gets its own strong password, saved encrypted on this PC. You can change any detail later.</div>
    </Sheet>
  )
}

function EditIdentitySheet({ identity, groups, onClose }: { identity: Identity; groups: Group[]; onClose: () => void }) {
  const [d, setD] = useState({
    groupId: identity.groupId,
    name: identity.name,
    username: identity.username,
    email: identity.email,
    firstName: identity.firstName,
    lastName: identity.lastName,
    birthday: identity.birthday,
    bio: identity.bio
  })
  const set = (k: keyof typeof d) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setD({ ...d, [k]: k === 'groupId' ? Number(e.target.value) : e.target.value })
  const save = async () => {
    await api.updateIdentity(identity.id, d)
    onClose()
  }
  return (
    <Sheet
      title={`Edit ${identity.name}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn primary" disabled={!d.name.trim()} onClick={() => void save()}>
            Save
          </button>
        </>
      }
    >
      <div className="two">
        <label className="field">
          <span>Name</span>
          <input type="text" value={d.name} onChange={set('name')} />
        </label>
        <label className="field">
          <span>Group</span>
          <select value={d.groupId} onChange={set('groupId')}>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Username</span>
          <input type="text" value={d.username} onChange={set('username')} />
        </label>
        <label className="field">
          <span>Email</span>
          <input type="text" value={d.email} onChange={set('email')} />
        </label>
        <label className="field">
          <span>First name (Google asks)</span>
          <input type="text" value={d.firstName} onChange={set('firstName')} placeholder={d.name} />
        </label>
        <label className="field">
          <span>Last name (optional)</span>
          <input type="text" value={d.lastName} onChange={set('lastName')} />
        </label>
        <label className="field">
          <span>Birthday</span>
          <input type="date" value={d.birthday} onChange={set('birthday')} />
        </label>
      </div>
      <label className="field">
        <span>Bio</span>
        <textarea value={d.bio} onChange={set('bio')} />
      </label>
      <div className="footnote">Moving it to another group keeps its current Chrome window.</div>
    </Sheet>
  )
}
