// Small shared pieces: icons, platform badges, switches, sheets.
import { useEffect, useRef, type ReactNode } from 'react'
import type { Group, Platform } from '../../shared/types'

export const PLATFORM_NAME: Record<Platform, string> = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok' }

type IconName =
  | 'queue' | 'board' | 'people' | 'sparkle' | 'gear' | 'plus' | 'search' | 'check' | 'copy' | 'eye' | 'eyeOff'
  | 'trash' | 'open' | 'refresh' | 'more' | 'lock' | 'folder' | 'chevron' | 'x' | 'bolt' | 'send' | 'edit'

const PATHS: Record<IconName, ReactNode> = {
  queue: <><rect x="3" y="4" width="18" height="12" rx="3" /><path d="M7 20h10" /><path d="M10.5 8.5v4l3.5-2z" fill="currentColor" stroke="none" /></>,
  board: <><path d="M4 12.5l3.5 3.5L14 9.5" /><path d="M13 16h7M15 12h5M17 8h3" /></>,
  people: <><circle cx="9" cy="8" r="3.2" /><path d="M3.5 19c.8-3.2 3-5 5.5-5s4.7 1.8 5.5 5" /><circle cx="17" cy="9" r="2.4" /><path d="M16 14c2.4 0 4 1.5 4.6 4.2" /></>,
  sparkle: <><path d="M12 3.5l1.8 4.7 4.7 1.8-4.7 1.8L12 16.5l-1.8-4.7L5.5 10l4.7-1.8z" /><path d="M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 2.8v2.4M12 18.8v2.4M4.2 7l2 1.2M17.8 15.8l2 1.2M4.2 17l2-1.2M17.8 8.2l2-1.2" /><circle cx="12" cy="12" r="7" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  search: <><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.5-4.5" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  copy: <><rect x="8" y="8" width="11" height="12" rx="2.5" /><path d="M5 15V6.5A2.5 2.5 0 017.5 4H14" /></>,
  eye: <><path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></>,
  eyeOff: <><path d="M3 3l18 18" /><path d="M10.6 5.6A9.6 9.6 0 0112 5.5c6 0 9.5 6.5 9.5 6.5a16.4 16.4 0 01-3 3.8M6.3 7.3C3.9 9 2.5 12 2.5 12s3.5 6.5 9.5 6.5c1.4 0 2.7-.3 3.8-.9" /></>,
  trash: <><path d="M4.5 7h15M9.5 7V4.8h5V7" /><path d="M6.5 7l1 12.2h9L17.5 7" /></>,
  open: <><path d="M14 4.5h5.5V10" /><path d="M19.5 4.5L11 13" /><path d="M18 14v4.5a1.5 1.5 0 01-1.5 1.5h-11A1.5 1.5 0 014 18.5v-11A1.5 1.5 0 015.5 6H10" /></>,
  refresh: <><path d="M19.5 12a7.5 7.5 0 11-2.2-5.3" /><path d="M19.5 4.5v4h-4" /></>,
  more: <><circle cx="6" cy="12" r="1.4" fill="currentColor" /><circle cx="12" cy="12" r="1.4" fill="currentColor" /><circle cx="18" cy="12" r="1.4" fill="currentColor" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="9.5" rx="2.5" /><path d="M8.5 10.5V8a3.5 3.5 0 017 0v2.5" /></>,
  folder: <path d="M3.5 7.5A2 2 0 015.5 5.5h4l2 2.5h7a2 2 0 012 2V17a2 2 0 01-2 2h-13a2 2 0 01-2-2z" />,
  chevron: <path d="M9.5 6l6 6-6 6" />,
  x: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  bolt: <path d="M13.5 3L5.5 13.5h6L10.5 21l8-10.5h-6z" />,
  send: <><path d="M4 12l16-7.5-5.5 16-3-6.5z" /><path d="M11.5 14L20 4.5" /></>,
  edit: <><path d="M15.5 5.5l3 3L9 18l-4 1 1-4z" /></>
}

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  )
}

/** A small rounded app-style tile for each platform. Generic shapes, not the brands' logos. */
export function PlatformTile({ p, size = 30 }: { p: Platform; size?: number }) {
  return (
    <span className={`tile ${p}`} style={{ width: size, height: size }} title={PLATFORM_NAME[p]} aria-label={PLATFORM_NAME[p]}>
      <svg viewBox="0 0 24 24" width={size * 0.58} height={size * 0.58} fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {p === 'youtube' && <path d="M9.5 7.5v9l7.5-4.5z" fill="#fff" />}
        {p === 'instagram' && (
          <>
            <rect x="4.5" y="4.5" width="15" height="15" rx="4.5" />
            <circle cx="12" cy="12" r="3.5" />
            <circle cx="16.6" cy="7.4" r=".6" fill="#fff" />
          </>
        )}
        {p === 'tiktok' && (
          <>
            <path d="M13 4.5v10.2a3.2 3.2 0 11-3.2-3.2" />
            <path d="M13 4.5c.4 2.4 2 3.9 4.5 4.1" />
          </>
        )}
      </svg>
    </span>
  )
}

export function Dot({ group }: { group?: Group }) {
  return <span className={`dot c-${group?.color ?? 'gray'}`} aria-hidden="true" />
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />
}

export function Sheet({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    ref.current?.querySelector<HTMLElement>('.sheet-body input, .sheet-body select, .sheet-body textarea, .sheet-body button')?.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`sheet ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <header className="sheet-head">
          <h3>{title}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="x" />
          </button>
        </header>
        <div className="sheet-body">{children}</div>
        {footer && <footer className="sheet-foot">{footer}</footer>}
      </div>
    </div>
  )
}

export function Empty({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Icon name={icon} size={26} />
      </span>
      <div className="empty-title">{title}</div>
      {children && <div className="empty-text">{children}</div>}
    </div>
  )
}

/** "2 min ago" style. */
export function ago(ms: number): string {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000))
  if (s < 45) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`
}
