import { useState } from 'react'
import { BadgeCheck, ChevronDown, ChevronRight, Package, Sparkles } from 'lucide-react'
import { THEMES } from '../app/themes'
import type { Ctx } from '../app/types'
import { Sheet } from '../components/Sheet'
import { SwitchRow } from '../components/ui'

/* Profile: account, stats (separated from the inventory row), settings
   persisted in Telegram CloudStorage, theme previews, guide sheet.
   No debug footer in production help. */

const GUIDE: Array<[string, string]> = [
  ['Preset stickers', 'Pick a preset on Create — Characters, Badges & Gifts, Text & Lettering or Objects & Chat. Add your words or a logo, open Typeface / Colours / Fit & placement to tune it, then Make TGS sticker. The animation stays, your content goes inside it.'],
  ['Fonts & logo', 'Choose a built-in font or upload your own .ttf / .otf / .woff — it applies instantly. Transparent PNG logos trace cleanest; use PNG to SVG on Create first for a cleaner logo.'],
  ['Send & download', 'Send to chat delivers the sticker to your chat with @TgsForgeBot — tap it there to save or forward. The small download icon saves the .tgs file instead. Everything you make is kept in Inventory.'],
  ['Add to a pack', 'Open @Stickers → /newanimated for TGS stickers or /newemojipack for custom emoji → upload the downloaded .tgs → choose an emoji → /publish. Static WebP/PNG packs use /newpack.'],
  ['Telegram limits', 'TGS: 512×512 canvas, 60 FPS, up to 3s loop, max 64 KB. Static sticker: one side 512px. Static emoji: 100×100. StickerForge enforces these on export.'],
]

function GuideSheet({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = useState(0)
  return (
    <Sheet label="Guide" title="Guide" onClose={onClose}>
      {GUIDE.map(([title, body], i) => (
        <div key={title} className="guide-item">
          <button type="button" className="guide-item-head" aria-expanded={open === i}
            onClick={() => setOpen(open === i ? -1 : i)}>
            <span>{title}</span>
            <ChevronDown size={17} className={`guide-chevron${open === i ? ' is-open' : ''}`} aria-hidden="true" />
          </button>
          {open === i && <p>{body}</p>}
        </div>
      ))}
    </Sheet>
  )
}

export function ProfileScreen({ ctx }: { ctx: Ctx }) {
  const user = ctx.tg?.initDataUnsafe?.user
  const name = user ? [user.first_name, user.last_name].filter(Boolean).join(' ') : 'Guest'
  const [photoOk, setPhotoOk] = useState(true)
  const [guideOpen, setGuideOpen] = useState(false)
  const downloads = Number(window.localStorage.getItem('sf-downloads') || 0)
  const packs = ctx.creations.filter(c => /strip|pack/i.test(c.kind)).length
  return (
    <section className="page">
      <div className="page-head"><h1>Profile</h1></div>
      <div className="card profile-card">
        {user?.photo_url && photoOk
          ? <img className="avatar" src={user.photo_url} alt="" referrerPolicy="no-referrer" onError={() => setPhotoOk(false)} />
          : <span className="avatar avatar-initial" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>}
        <span className="row-text">
          <strong className="profile-name">
            {name}
            {user?.is_premium && <BadgeCheck size={17} className="premium-badge" aria-label="Telegram Premium" />}
          </strong>
          <small>{user?.username ? `@${user.username}` : 'Open inside Telegram for your account'}</small>
        </span>
      </div>
      <div className="stats-row">
        <div className="card stat"><strong>{ctx.creations.length}</strong><small>Creations</small></div>
        <div className="card stat"><strong>{packs}</strong><small>Packs</small></div>
        <div className="card stat"><strong>{downloads}</strong><small>Downloads</small></div>
      </div>
      <button type="button" className="card inset-row profile-inventory" onClick={() => ctx.go('inventory')}>
        <span className="row-icon tint-blue"><Package size={20} /></span>
        <span className="row-text"><strong>Inventory</strong><small>Your packs & creations, downloads and deletes</small></span>
        <ChevronRight size={18} className="row-chevron" aria-hidden="true" />
      </button>
      <h2 className="section-title">Settings</h2>
      <div className="card settings-card">
        <SwitchRow title="Fullscreen" hint="Off opens in normal mode; on uses the whole screen"
          checked={ctx.settings.fullscreen}
          onChange={next => ctx.updateSettings({ fullscreen: next })} />
        <SwitchRow title="Autoplay previews" hint="Off keeps previews still until you tap; on plays visible ones"
          checked={ctx.settings.autoplay}
          onChange={next => ctx.updateSettings({ autoplay: next })} />
        <p className="hint settings-note">Saved to your Telegram account (CloudStorage), so they follow you across devices.</p>
      </div>
      <h2 className="section-title">Theme</h2>
      <div className="card">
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
      <h2 className="section-title">Guide</h2>
      <button type="button" className="card inset-row" onClick={() => setGuideOpen(true)}>
        <span className="row-icon tint-amber"><Sparkles size={20} /></span>
        <span className="row-text"><strong>How StickerForge works</strong><small>Presets, fonts, packs and Telegram limits</small></span>
        <ChevronRight size={18} className="row-chevron" aria-hidden="true" />
      </button>
      {guideOpen && <GuideSheet onClose={() => setGuideOpen(false)} />}
    </section>
  )
}
