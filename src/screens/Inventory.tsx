import { useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, Package, Sparkles, Trash2 } from 'lucide-react'
import type { Creation, Ctx } from '../app/types'
import { TgsPreview } from '../components/Preview'
import { GlideTabs, Spinner, TelegramPlane } from '../components/ui'

/* Inventory: uniform cards, fixed-aspect thumbs at real quality,
   filenames truncated inside their box, actions pinned to the bottom.
   Static frames by default; tap plays once (autoplay is a setting). */

const FILTERS = ['All', 'Stickers', 'Emoji', 'SVG'] as const

function matches(filter: string, creation: Creation): boolean {
  return filter === 'All' ? true
    : filter === 'Stickers' ? /sticker|text/i.test(creation.kind)
    : filter === 'Emoji' ? /emoji|strip/i.test(creation.kind)
    : /svg/i.test(creation.kind)
}

export function InventoryScreen({ ctx }: { ctx: Ctx }) {
  const [filter, setFilter] = useState<string>('All')
  const items = ctx.creations.filter(c => matches(filter, c))
  // Recipe creations synced from CloudStorage arrive without file
  // data — regenerate the first few previews automatically (the
  // rest on Send/Download) so the grid is not blank on a new device.
  const regenTried = useRef(new Set<string>())
  useEffect(() => {
    const missing = ctx.creations
      .filter(c => c.recipe && !c.dataUrl && !regenTried.current.has(c.id))
      .slice(0, 8)
    for (const c of missing) {
      regenTried.current.add(c.id)
      void ctx.regenerateCreation(c)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx.creations])
  const creationBlob = async (c: Creation): Promise<Blob | null> => {
    if (c.dataUrl) return (await fetch(c.dataUrl)).blob()
    if (c.recipe) return ctx.regenerateCreation(c)
    ctx.setNotice('This creation was too large to keep; remake it to download again.')
    return null
  }
  const downloadCreation = async (c: Creation) => {
    const blob = await creationBlob(c)
    if (!blob) return
    const type = c.filename?.endsWith('.webm') ? 'video/webm'
      : c.filename?.endsWith('.svg') ? 'image/svg+xml'
      : 'application/x-tgsticker'
    await ctx.download(blob, c.filename || 'sticker.tgs', type)
  }
  return (
    <section className="page inventory-page">
      <div className="page-head page-head-main">
        <h1>Inventory</h1>
        <p>Your stickers, emoji and exports, synced to your Telegram account.</p>
      </div>
      <GlideTabs label="Inventory filters" value={filter} onChange={setFilter}
        options={FILTERS.map(k => ({ value: k, label: k }))} />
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
                {ctx.canSend && (c.dataUrl || c.recipe) && (
                  <button type="button" className="icon-btn" aria-label="Send to chat" disabled={Boolean(ctx.sending)}
                    onClick={() => void creationBlob(c).then(b => b && ctx.sendToChat(b, c.filename || 'sticker.webm'))}>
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
