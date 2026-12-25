import { useState } from 'react'
import { ArrowDownToLine, Package, Sparkles, Trash2 } from 'lucide-react'
import type { Creation, Ctx } from '../app/types'
import { TgsPreview } from '../components/Preview'
import { Spinner, TelegramPlane } from '../components/ui'

/* Inventory: uniform cards, fixed-aspect thumbs at real quality,
   filenames truncated inside their box, actions pinned to the bottom.
   Static frames by default; tap plays once (autoplay is a setting). */

const FILTERS = ['All', 'Stickers', 'Emoji', 'SVG', 'Video'] as const

function matches(filter: string, creation: Creation): boolean {
  return filter === 'All' ? true
    : filter === 'Stickers' ? /sticker|text/i.test(creation.kind)
    : filter === 'Emoji' ? /emoji|strip/i.test(creation.kind)
    : filter === 'SVG' ? /svg/i.test(creation.kind)
    : /video/i.test(creation.kind)
}

export function InventoryScreen({ ctx }: { ctx: Ctx }) {
  const [filter, setFilter] = useState<string>('All')
  const items = ctx.creations.filter(c => matches(filter, c))
  const downloadCreation = async (c: Creation) => {
    if (!c.dataUrl) {
      ctx.setNotice('This creation was too large to keep locally; remake it to download again.')
      return
    }
    const blob = await (await fetch(c.dataUrl)).blob()
    const type = c.filename?.endsWith('.webm') ? 'video/webm'
      : c.filename?.endsWith('.svg') ? 'image/svg+xml'
      : 'application/x-tgsticker'
    await ctx.download(blob, c.filename || 'sticker.tgs', type)
  }
  return (
    <section className="page inventory-page">
      <div className="page-head">
        <h1>Inventory</h1>
        <p>Your stickers, emoji and exports, kept on this device.</p>
      </div>
      <div className="chip-row pill-tabs" role="tablist" aria-label="Inventory filters">
        {FILTERS.map(k => (
          <button key={k} type="button" role="tab" aria-selected={filter === k}
            className={`chip${filter === k ? ' is-active' : ''}`} onClick={() => setFilter(k)}>{k}</button>
        ))}
      </div>
      {!items.length ? (
        <div className="card empty empty-state">
          <Package size={34} />
          <strong>{ctx.creations.length ? 'Nothing in this filter' : 'Inventory is empty'}</strong>
          <p>Make a sticker or emoji and it will be stored here.</p>
          <button type="button" className="btn btn-primary" onClick={() => ctx.go('create')}>Start creating</button>
        </div>
      ) : (
        <div className="feed-grid inventory-grid">
          {items.map(c => (
            <article key={c.id} className="card feed-card">
              <div className="feed-thumb checker">
                {c.dataUrl && c.filename?.endsWith('.tgs')
                  ? <TgsPreview src={c.dataUrl} autoplay={ctx.settings.autoplay} />
                  : c.thumb
                    ? <img src={c.thumb} alt="" />
                    : <Sparkles size={26} />}
              </div>
              <strong className="feed-title" title={c.title}>{c.title}</strong>
              <small className="feed-meta" title={`${c.kind} · ${new Date(c.created).toLocaleDateString()}`}>
                {c.kind} · {new Date(c.created).toLocaleDateString()}
              </small>
              <div className="feed-actions">
                {ctx.canSend && c.dataUrl && (
                  <button type="button" className="icon-btn" aria-label="Send to chat" disabled={Boolean(ctx.sending)}
                    onClick={() => void fetch(c.dataUrl as string).then(r => r.blob()).then(b => ctx.sendToChat(b, c.filename || 'sticker.webm'))}>
                    {ctx.sending === (c.filename || 'sticker.webm') ? <Spinner size={17} /> : <TelegramPlane size={16} />}
                  </button>
                )}
                <button type="button" className="icon-btn" aria-label="Download" disabled={Boolean(ctx.downloading)}
                  onClick={() => void downloadCreation(c)}>
                  {ctx.downloading === c.filename ? <Spinner size={17} /> : <ArrowDownToLine size={17} />}
                </button>
                <button type="button" className="icon-btn danger" aria-label="Delete"
                  onClick={() => ctx.setCreations(prev => prev.filter(x => x.id !== c.id))}>
                  <Trash2 size={17} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
