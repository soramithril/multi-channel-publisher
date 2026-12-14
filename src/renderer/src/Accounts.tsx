import { useState } from 'react'
import { GROUP_COLORS, PLATFORMS, type Account, type Group, type GroupColor, type NewAccount, type Platform } from '../../shared/types'
import type { Data, Tab } from './App'
import { Dot, Empty, Icon, PLATFORM_NAME, PlatformTile, Sheet, Switch } from './ui'

const api = window.api

export function AccountsPage({
  data,
  groupFilter,
  setGroupFilter,
  go
}: {
  data: Data
  groupFilter: number | null
  setGroupFilter: (id: number | null) => void
  go: (t: Tab) => void
}) {
  const [query, setQuery] = useState('')
  const [platform, setPlatform] = useState<Platform | 'all'>('all')
  const [sheet, setSheet] = useState<{ kind: 'group'; group?: Group } | { kind: 'account'; groupId?: number } | null>(null)
  const current = data.groups.find((g) => g.id === groupFilter)
  const groups = current ? [current] : data.groups
  const q = query.trim().toLowerCase()
  const matches = (a: Account) =>
    (platform === 'all' || a.platform === platform) && (!q || `${a.name} ${a.handle} ${a.hashtags}`.toLowerCase().includes(q))

  return (
    <>
      <header className="title-row">
        <div>
          <h1 className="row gap10">
            {current && <Dot group={current} />}
            {current ? current.name : 'Accounts'}
          </h1>
          <p className="sub">
            {current
              ? current.private
                ? 'Private group: each account lives in its own browser profile, apart from everything else.'
                : 'Switch an account off and it leaves the Send list without losing its settings.'
              : 'Every account, by group. Switch one off and it leaves the Send list without losing its settings.'}
          </p>
        </div>
        <div className="row">
          {current && (
            <button type="button" className="btn" onClick={() => setSheet({ kind: 'group', group: current })}>
              <Icon name="edit" size={15} /> Edit group
            </button>
          )}
          <button type="button" className="btn" onClick={() => setSheet({ kind: 'group' })}>
            <Icon name="plus" size={15} /> New group
          </button>
          <button type="button" className="btn primary" onClick={() => setSheet({ kind: 'account', groupId: current?.id })}>
            <Icon name="plus" size={15} /> Add account
          </button>
        </div>
      </header>

      <div className="row wrap" style={{ marginBottom: 18 }}>
        <label className="search grow">
          <Icon name="search" size={16} />
          <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search names, handles, hashtags" aria-label="Search accounts" />
        </label>
        <div className="seg">
          {(['all', ...PLATFORMS] as const).map((p) => (
            <button type="button" key={p} className={platform === p ? 'on' : ''} onClick={() => setPlatform(p)}>
              {p === 'all' ? 'All' : PLATFORM_NAME[p]}
            </button>
          ))}
        </div>
        {current && (
          <button type="button" className="link" onClick={() => setGroupFilter(null)}>
            Show all groups
          </button>
        )}
      </div>

      {groups.map((g) => {
        const all = data.accounts.filter((a) => a.groupId === g.id)
        const list = all.filter(matches)
        if (!current && q && !list.length) return null
        return (
          <section key={g.id} className="group-block">
            <div className="group-head">
              <Dot group={g} />
              <button type="button" className="link-quiet grow" onClick={() => setGroupFilter(g.id)}>
                {g.name}
                <span className="muted"> · {all.length}</span>
                {g.private && (
                  <span className="tag" style={{ marginLeft: 8 }}>
                    <Icon name="lock" size={11} /> Private
                  </span>
                )}
              </button>
              <button type="button" className="icon-btn" aria-label={`Edit ${g.name}`} onClick={() => setSheet({ kind: 'group', group: g })}>
                <Icon name="more" />
              </button>
            </div>
            {list.length === 0 ? (
              <div className="card">
                <Empty icon="people" title={all.length ? 'No matches' : 'No accounts yet'}>
                  {!all.length && (
                    <div className="row center">
                      <button type="button" className="btn" onClick={() => setSheet({ kind: 'account', groupId: g.id })}>
                        Add one by hand
                      </button>
                      <button type="button" className="btn" onClick={() => go('new')}>
                        Set up new accounts
                      </button>
                    </div>
                  )}
                </Empty>
              </div>
            ) : (
              <div className="list">
                {list.map((a) => (
                  <AccountRow key={a.id} a={a} groups={data.groups} />
                ))}
              </div>
            )}
          </section>
        )
      })}

      {sheet?.kind === 'group' && <GroupSheet group={sheet.group} groups={data.groups} accounts={data.accounts} onClose={() => setSheet(null)} />}
      {sheet?.kind === 'account' && <AddAccountSheet groups={data.groups} groupId={sheet.groupId} onClose={() => setSheet(null)} />}
    </>
  )
}

function AccountRow({ a, groups }: { a: Account; groups: Group[] }) {
  const [hashtags, setHashtags] = useState(a.hashtags)
  const [note, setNote] = useState('')
  return (
    <div className={`list-row ${a.enabled ? '' : 'dim'}`}>
      <PlatformTile p={a.platform} />
      <span style={{ width: 210 }} className="nogrow">
        <span className="block ellipsis strong">{a.name}</span>
        <span className="small muted block ellipsis">{a.handle || PLATFORM_NAME[a.platform]}</span>
      </span>
      <input
        type="text"
        className="inline-input grow"
        value={hashtags}
        placeholder="Saved hashtags, e.g. #minecraft #shorts"
        aria-label={`Hashtags for ${a.name}`}
        onChange={(e) => setHashtags(e.target.value)}
        onBlur={() => hashtags !== a.hashtags && void api.updateAccount(a.id, { hashtags })}
      />
      <span className={`pill ${a.connected ? 'ok' : ''}`}>{a.connected ? 'Connected' : a.platform === 'tiktok' ? 'By hand' : 'Not connected'}</span>
      <select className="mini-select" value={a.groupId} aria-label={`Group for ${a.name}`} onChange={(e) => void api.updateAccount(a.id, { groupId: Number(e.target.value) })}>
        {groups.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
      </select>
      {a.profileDir && (
        <button
          type="button"
          className="icon-btn"
          title="Open in its own browser profile"
          aria-label={`Open ${a.name} in its browser profile`}
          onClick={async () => {
            try {
              await api.openAccount(a.id)
            } catch (e) {
              setNote((e as Error).message)
            }
          }}
        >
          <Icon name="open" size={16} />
        </button>
      )}
      <Switch on={a.enabled} label={`${a.name} on or off`} onChange={(v) => void api.updateAccount(a.id, { enabled: v })} />
      <button
        type="button"
        className="icon-btn danger"
        aria-label={`Remove ${a.name}`}
        onClick={() => confirm(`Remove ${a.name} from Publisher? Its rows in Status go too. The account itself is not touched.`) && void api.removeAccount(a.id)}
      >
        <Icon name="trash" size={16} />
      </button>
      {note && <span className="small bad-text">{note}</span>}
    </div>
  )
}

export function ColorPicker({ value, onChange }: { value: GroupColor; onChange: (c: GroupColor) => void }) {
  return (
    <div className="swatches" role="radiogroup" aria-label="Colour">
      {GROUP_COLORS.map((c) => (
        <button
          type="button"
          key={c}
          role="radio"
          aria-checked={value === c}
          aria-label={c}
          className={`swatch c-${c} ${value === c ? 'on' : ''}`}
          onClick={() => onChange(c)}
        />
      ))}
    </div>
  )
}

function GroupSheet({ group, groups, accounts, onClose }: { group?: Group; groups: Group[]; accounts: Account[]; onClose: () => void }) {
  const [name, setName] = useState(group?.name ?? '')
  const [color, setColor] = useState<GroupColor>(group?.color ?? GROUP_COLORS[groups.length % GROUP_COLORS.length])
  const [isPrivate, setPrivate] = useState(group?.private ?? false)
  const others = groups.filter((g) => g.id !== group?.id)
  const [moveTo, setMoveTo] = useState<number>(others[0]?.id ?? 0)
  const [error, setError] = useState('')
  const count = group ? accounts.filter((a) => a.groupId === group.id).length : 0

  const save = async () => {
    if (!name.trim()) return
    if (group) await api.updateGroup(group.id, { name, color, private: isPrivate })
    else await api.addGroup(name, color, isPrivate)
    onClose()
  }

  return (
    <Sheet
      title={group ? 'Edit group' : 'New group'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn primary" disabled={!name.trim()} onClick={() => void save()}>
            {group ? 'Save' : 'Create group'}
          </button>
        </>
      }
    >
      <label className="field">
        <span>Name</span>
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Clipping channels" onKeyDown={(e) => e.key === 'Enter' && void save()} />
      </label>
      <div className="field">
        <span>Colour</span>
        <ColorPicker value={color} onChange={setColor} />
      </div>
      <div className="list" style={{ marginTop: 6 }}>
        <div className="list-row">
          <span className="grow">
            <span className="block">Private group</span>
            <span className="small muted block">Each new account gets its own browser profile and the privacy checklist. Use it for anything that shouldn't be linked to you.</span>
          </span>
          <Switch on={isPrivate} onChange={setPrivate} label="Private group" />
        </div>
      </div>

      {group && others.length > 0 && (
        <div className="danger-zone">
          <div className="strong">Delete this group</div>
          <div className="small muted" style={{ margin: '4px 0 10px' }}>
            {count ? `Its ${count} account${count === 1 ? '' : 's'} and any set-ups in progress move to:` : 'It has no accounts. Anything in progress moves to:'}
          </div>
          <div className="row">
            <select value={moveTo} onChange={(e) => setMoveTo(Number(e.target.value))} aria-label="Move accounts to">
              {others.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn danger-solid nowrap"
              onClick={async () => {
                try {
                  await api.removeGroup(group.id, moveTo)
                  onClose()
                } catch (e) {
                  setError((e as Error).message)
                }
              }}
            >
              Delete group
            </button>
          </div>
          {error && <div className="small bad-text">{error}</div>}
        </div>
      )}
    </Sheet>
  )
}

function AddAccountSheet({ groups, groupId, onClose }: { groups: Group[]; groupId?: number; onClose: () => void }) {
  const [draft, setDraft] = useState<NewAccount>({ platform: 'youtube', name: '', handle: '', groupId: groupId ?? groups[0]?.id ?? 0, hashtags: '' })
  const add = async () => {
    if (!draft.name.trim()) return
    await api.addAccount(draft)
    onClose()
  }
  return (
    <Sheet
      title="Add an existing account"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn primary" disabled={!draft.name.trim()} onClick={() => void add()}>
            Add account
          </button>
        </>
      }
    >
      <p className="small muted" style={{ marginTop: 0 }}>
        For an account that already exists. To make new ones, use New accounts.
      </p>
      <div className="field">
        <span>Platform</span>
        <div className="seg full">
          {PLATFORMS.map((p) => (
            <button type="button" key={p} className={draft.platform === p ? 'on' : ''} onClick={() => setDraft({ ...draft, platform: p })}>
              {PLATFORM_NAME[p]}
            </button>
          ))}
        </div>
      </div>
      <label className="field">
        <span>Name (just for you)</span>
        <input type="text" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Minecraft clips" />
      </label>
      <div className="two">
        <label className="field">
          <span>Handle</span>
          <input type="text" value={draft.handle} onChange={(e) => setDraft({ ...draft, handle: e.target.value })} placeholder="@handle" />
        </label>
        <label className="field">
          <span>Group</span>
          <select value={draft.groupId} onChange={(e) => setDraft({ ...draft, groupId: Number(e.target.value) })}>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="field">
        <span>Saved hashtags</span>
        <input type="text" value={draft.hashtags} onChange={(e) => setDraft({ ...draft, hashtags: e.target.value })} placeholder="#minecraft #shorts" />
      </label>
    </Sheet>
  )
}
