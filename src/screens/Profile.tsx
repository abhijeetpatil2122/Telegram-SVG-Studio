import { useRef, useState } from 'react'
import { BadgeCheck, BookOpen, ChevronDown, ChevronRight, Package, Palette, Play, ShieldCheck, Sparkles, Trash2 } from 'lucide-react'
import { THEMES } from '../app/themes'
import type { Ctx } from '../app/types'
import { Sheet } from '../components/Sheet'
import { Switch } from '../components/ui'
import { clearCloudInventory, telegramUserId } from '../lib/inventory'
import { haptic, type TelegramWebApp } from '../lib/telegram'
import { DOWNLOADS_KEY, readUserStorage } from '../lib/user-storage'

/* Profile: Telegram-profile layout — centred avatar/name/username,
   pill actions, then grouped cards (stats, settings, appearance,
   guide) with in-card group heads. Settings persist in Telegram
   CloudStorage. No debug footer in production help. */

const GUIDE: Array<[string, string]> = [
  ['Preset stickers', 'Pick a preset on Create — Characters, Badges & Gifts, Text & Lettering or 18+. Add your words or a logo, open Typeface / Colours / Fit & placement to tune it, then Make TGS sticker. The animation stays, your content goes inside it.'],
  ['Fonts & logo', 'Choose a built-in font or upload your own .ttf / .otf / .woff — it applies instantly. Transparent PNG logos trace cleanest; use PNG to SVG on Create first for a cleaner logo.'],
  ['Send & download', 'Send to chat delivers the sticker to your chat with @TgsForgeBot — tap it there to save or forward. The small download icon saves the .tgs file instead. Everything you make is kept in Inventory.'],
  ['Add to a pack', 'Open @Stickers → /newanimated for TGS stickers or /newemojipack for custom emoji → upload the downloaded .tgs → choose an emoji → /publish. Static WebP/PNG packs use /newpack.'],
  ['Telegram limits', 'TGS: 512×512 canvas, 60 FPS, up to 3s loop, max 64 KB. Static sticker: one side 512px. Static emoji: 100×100. StickerForge enforces these on export.'],
]

function GuideSheet({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = useState(0)
  return (
    <Sheet label="Guide" title="Guide" className="guide-sheet" onClose={onClose}>
      <div className="guide-list">
      {GUIDE.map(([title, body], i) => (
        <div key={title} className="guide-item">
          <button type="button" className="guide-item-head" aria-expanded={open === i}
            onClick={() => setOpen(open === i ? -1 : i)}>
            <span>{title}</span>
            <ChevronDown size={17} className={`guide-chevron${open === i ? ' is-open' : ''}`} aria-hidden="true" />
          </button>
          <div className={`guide-answer${open === i ? ' is-open' : ''}`} aria-hidden={open !== i}>
            <div className="guide-answer-inner"><p>{body}</p></div>
          </div>
        </div>
      ))}
      </div>
    </Sheet>
  )
}

/** Native destructive confirm: Telegram popup with a destructive
    button first, then showConfirm, then the browser confirm
    outside Telegram (dev). Cancelling does nothing. */
export function confirmDestructive(
  tg: TelegramWebApp | undefined,
  opts: { title: string; message: string; confirmText: string },
  onConfirm: () => void,
): void {
  try {
    if (tg?.showPopup) {
      tg.showPopup({
        title: opts.title,
        message: opts.message,
        buttons: [
          { id: 'cancel', type: 'cancel', text: 'Cancel' },
          { id: 'confirm', type: 'destructive', text: opts.confirmText },
        ],
      }, id => { if (id === 'confirm') onConfirm() })
      return
    }
    if (tg?.showConfirm) {
      tg.showConfirm(opts.message, confirmed => { if (confirmed) onConfirm() })
      return
    }
  } catch { /* fall through to the browser confirm */ }
  if (window.confirm(opts.message)) onConfirm()
}

export function ProfileScreen({ ctx }: { ctx: Ctx }) {
  const user = ctx.tg?.initDataUnsafe?.user
  const name = user ? [user.first_name, user.last_name].filter(Boolean).join(' ') : 'Guest'
  const [photoOk, setPhotoOk] = useState(true)
  const [guideOpen, setGuideOpen] = useState(false)
  const appearanceRef = useRef<HTMLDivElement>(null)
  const downloads = Number(readUserStorage(window.localStorage, DOWNLOADS_KEY, telegramUserId(ctx.tg)) || 0)
  const packs = ctx.creations.filter(c => /strip|pack/i.test(c.kind)).length
  /* Clear the whole Inventory for this Telegram user only: the
     scoped storage key is removed and the shell state emptied
     (its save effect writes the empty list back under the same
     per-user key). Other accounts on this device keep theirs. */
  const clearInventory = () => {
    const count = ctx.creations.length
    if (!count) return
    confirmDestructive(ctx.tg, {
      title: 'Clear Inventory?',
      message: `All ${count} creation${count === 1 ? '' : 's'} in your Inventory will be deleted from this device and your Telegram cloud storage. This cannot be undone.`,
      confirmText: 'Clear',
    }, () => {
      void clearCloudInventory(ctx.tg, window.localStorage, telegramUserId(ctx.tg))
      ctx.setCreations([])
      haptic(ctx.tg, 'warning')
      ctx.setNotice('Inventory cleared.')
    })
  }
  return (
    <section className="page profile-page">
      <div className="page-head page-head-main"><h1>Profile</h1></div>
      <div className="profile-hero">
        {user?.photo_url && photoOk
          ? <img className="avatar avatar-xl" width={96} height={96} src={user.photo_url} alt="" referrerPolicy="no-referrer" onError={() => setPhotoOk(false)} />
          : <span className="avatar avatar-initial avatar-xl" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>}
        <strong className="profile-name profile-hero-name">
          {name}
          {user?.is_premium && <BadgeCheck size={19} className="premium-badge" aria-label="Telegram Premium" />}
        </strong>
        <span className="profile-username">{user?.username ? `@${user.username}` : 'Open inside Telegram for your account'}</span>
      </div>
      <div className="profile-actions">
        <button type="button" className="profile-action" onClick={() => ctx.go('inventory')}>
          <Package size={20} aria-hidden="true" /><span>Inventory</span>
        </button>
        <button type="button" className="profile-action" onClick={() => setGuideOpen(true)}>
          <BookOpen size={20} aria-hidden="true" /><span>Guide</span>
        </button>
        <button type="button" className="profile-action"
          onClick={() => appearanceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
          <Palette size={20} aria-hidden="true" /><span>Theme</span>
        </button>
      </div>
      <div className="card grouped-card stats-card">
        <h2 className="group-head">Your library</h2>
        <div className="stats-row">
          <div className="stat"><strong>{ctx.creations.length}</strong><small>Creations</small></div>
          <div className="stat"><strong>{packs}</strong><small>Packs</small></div>
          <div className="stat"><strong>{downloads}</strong><small>Downloads</small></div>
        </div>
      </div>
      <div className="settings-group">
        <div className="card grouped-card settings-card">
          <h2 className="group-head">Settings</h2>
          <div className="settings-row">
            <span className="settings-icon-tile" aria-hidden="true"><Play size={18} strokeWidth={2.2} fill="currentColor" /></span>
            <span className="row-text"><strong>Autoplay previews</strong></span>
            <Switch label="Autoplay previews" checked={ctx.settings.autoplay}
              onChange={next => ctx.updateSettings({ autoplay: next })} />
          </div>
          {ctx.creations.length > 0 && (
            <button type="button" className="settings-row settings-clear-row"
              onClick={clearInventory}>
              <span className="settings-icon-tile settings-clear-tile" aria-hidden="true">
                <Trash2 size={18} strokeWidth={2.2} />
              </span>
              <span className="row-text">
                <strong>Clear Inventory</strong>
                <small>{`${ctx.creations.length} creation${ctx.creations.length === 1 ? '' : 's'} on this device`}</small>
              </span>
            </button>
          )}
        </div>
        <p className="settings-footnote">Off keeps previews still until you tap one; on plays the visible ones.</p>
        {ctx.isAdmin && (
          <div className="card grouped-card settings-card admin-settings-card">
            <h2 className="group-head">Owner</h2>
            <button type="button" className="inset-row admin-row-btn" onClick={() => ctx.go('admin')}>
              <span className="row-icon tint-violet"><ShieldCheck size={20} /></span>
              <span className="row-text"><strong>Admin panel</strong><small>Free / Paid, Stars prices and payment stats</small></span>
              <ChevronRight size={18} className="row-chevron" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
      <div ref={appearanceRef} className="card grouped-card appearance-card" id="profile-appearance">
        <h2 className="group-head">Appearance</h2>
        <div className="theme-grid">
          {THEMES.map(theme => (
            <button key={theme.value} type="button"
              className={`theme-card${ctx.theme === theme.value ? ' is-active' : ''}`}
              aria-pressed={ctx.theme === theme.value} onClick={() => ctx.setTheme(theme.value)}>
              <span className="theme-mock" style={{ background: theme.bg }} aria-hidden="true">
                <span className="theme-mock-card" style={{ background: theme.card }}>
                  <i style={{ background: theme.text }} /><i style={{ background: theme.text }} />
                </span>
                <span className="theme-mock-btn" style={{ background: theme.accent }} />
              </span>
              <span className="row-text"><strong>{theme.name}</strong><small>{theme.hint}</small></span>
            </button>
          ))}
        </div>
      </div>
      <div className="card grouped-card guide-card">
        <h2 className="group-head">Guide</h2>
        <button type="button" className="inset-row" onClick={() => setGuideOpen(true)}>
          <span className="row-icon tint-amber"><Sparkles size={20} /></span>
          <span className="row-text"><strong>How StickerForge works</strong><small>Presets, fonts, packs and Telegram limits</small></span>
          <ChevronRight size={18} className="row-chevron" aria-hidden="true" />
        </button>
      </div>
      {guideOpen && <GuideSheet onClose={() => setGuideOpen(false)} />}
    </section>
  )
}
