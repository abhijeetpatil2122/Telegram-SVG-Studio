import { useEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, FileImage, Heart, MoreVertical, Shapes, Wand2 } from 'lucide-react'
import type { Ctx } from '../app/types'
import { PresetCard } from '../components/PresetCard'
import { Segmented } from '../components/ui'
import {
  PRICE_TABS, clampPage, filterPresets, pageCount, pageSlice,
  slideDirection, tabIndex, type CategoryFilter, type PriceTab,
} from '../lib/browse'
import { PRESET_CATEGORIES } from '../lib/presets'
import { haptic } from '../lib/telegram'

/* Create home (v8.12.0 browse separation): large title, centred
   All | Free | Paid pill (spring glide + directional content
   slide), 3-dot Categories menu combining with the tab, and
   pagination — 8 cards a page, only the current page mounts so
   only its previews load. No search bar. Browse state lives in
   the shell (ctx.browse) so back from the editor restores the
   exact tab/category/page/scroll. Library renders the same
   PresetBrowser. Paid is tagging only for now: badge + Paid tab,
   creation still works (Stars payment lands later). */

export type Filter = CategoryFilter

export function EmptyFavourites({ ctx }: { ctx: Ctx }) {
  return (
    <div className="card empty">
      <Heart size={28} />
      <strong>No favourites yet</strong>
      <p>Tap the heart on any preset to keep it here.</p>
      <button type="button" className="btn btn-primary"
        onClick={() => ctx.setBrowse({ filter: 'all', page: 1 })}>Browse presets</button>
    </div>
  )
}

function CategoryMenu({ ctx }: { ctx: Ctx }) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const { filter } = ctx.browse
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  const options: Array<{ value: CategoryFilter; label: string; count: number }> = [
    { value: 'all', label: 'All categories', count: ctx.presets.length },
    ...PRESET_CATEGORIES.map(cat => ({
      value: cat.id as CategoryFilter, label: cat.name,
      count: ctx.presets.filter(p => p.category === cat.id).length,
    })),
    { value: 'favourites', label: 'Favourites', count: ctx.favourites.length },
  ]
  const active = options.find(o => o.value === filter)
  return (
    <div ref={wrapRef} className="category-menu-wrap">
      <button type="button" className={`category-menu-btn glass-btn${filter !== 'all' ? ' is-filtered' : ''}`}
        aria-label={`Categories${active && filter !== 'all' ? `: ${active.label}` : ''}`}
        aria-haspopup="menu" aria-expanded={open}
        onClick={() => { haptic(ctx.tg, 'selection'); setOpen(v => !v) }}>
        <MoreVertical size={20} />
        {filter !== 'all' && <span className="category-menu-dot" aria-hidden="true" />}
      </button>
      {open && (
        <div className="category-menu" role="menu" aria-label="Categories">
          {options.map(option => (
            <button key={option.value} type="button" role="menuitemradio"
              aria-checked={filter === option.value}
              className={filter === option.value ? 'is-active' : ''}
              onClick={() => {
                haptic(ctx.tg, 'selection')
                ctx.setBrowse({ filter: option.value, page: 1 })
                setOpen(false)
              }}>
              <span className="category-menu-label">
                {option.value === 'favourites'
                  && <Heart size={14} fill={filter === 'favourites' ? 'currentColor' : 'none'} />}
                {option.label}
              </span>
              <span className="category-menu-count">{option.count}</span>
              <span className="category-menu-check" aria-hidden="true">
                {filter === option.value && <Check size={17} />}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function PresetBrowser({ ctx }: { ctx: Ctx }) {
  const { tab, filter, page } = ctx.browse
  const [direction, setDirection] = useState<'from-right' | 'from-left' | 'none'>('none')
  const barRef = useRef<HTMLDivElement>(null)
  const shown = filterPresets(ctx.presets, tab, filter, ctx.favourites)
  const pages = pageCount(shown.length)
  const safePage = clampPage(page, shown.length)
  const pageItems = pageSlice(shown, safePage)
  // A filter/tab change can shrink the list under the saved page
  // (e.g. unfavouriting the last card of a page) — clamp in state.
  useEffect(() => {
    if (page !== safePage) ctx.setBrowse({ page: safePage })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, safePage])
  const scrollToBar = () => {
    barRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' })
  }
  const onTab = (next: PriceTab) => {
    if (next === tab) return
    haptic(ctx.tg, 'selection')
    setDirection(slideDirection(tabIndex(tab), tabIndex(next)))
    ctx.setBrowse({ tab: next, page: 1 })
  }
  const onPage = (next: number) => {
    const target = clampPage(next, shown.length)
    if (target === safePage) return
    haptic(ctx.tg, 'selection')
    setDirection(slideDirection(safePage, target))
    ctx.setBrowse({ page: target })
    scrollToBar()
  }
  const activeCat = PRESET_CATEGORIES.find(c => c.id === filter)
  const sub = filter === 'favourites'
    ? 'Your starred presets, one tap away.'
    : tab === 'paid'
      ? 'Premium animations — Stars payment coming soon, free to create for now.'
      : tab === 'free'
        ? 'Free animations, ready to customise.'
        : activeCat
          ? activeCat.sub
          : 'Every preset, grouped by Characters, Badges & Gifts, Text & Lettering and 18+.'
  return (
    <>
      <div ref={barRef} className="browse-bar">
        <span className="browse-bar-spacer" aria-hidden="true" />
        <div className="browse-tabs">
          <Segmented label="Free and paid presets" columns={3} value={tab} onChange={onTab}
            options={PRICE_TABS.map(t => ({
              value: t.value,
              label: `${t.label} ${filterPresets(ctx.presets, t.value, filter, ctx.favourites).length}`,
            }))} />
        </div>
        <CategoryMenu ctx={ctx} />
      </div>
      <p className="cat-sub">{sub}</p>
      {pageItems.length ? (
        <div key={`${tab}-${filter}-${safePage}`}
          className={`preset-grid browse-grid${direction !== 'none' ? ` slide-${direction}` : ''}`}>
          {pageItems.map(p => <PresetCard key={p.id} preset={p} ctx={ctx} onClick={() => ctx.openPreset(p)} />)}
        </div>
      ) : filter === 'favourites' && tab === 'all' ? <EmptyFavourites ctx={ctx} /> : (
        <div className="card empty empty-state">
          <Heart size={28} />
          <strong>Nothing here yet</strong>
          <p>Try a different tab or category.</p>
        </div>
      )}
      {pages > 1 && (
        <nav className="pagination" aria-label="Preset pages">
          <button type="button" className="pagination-btn glass-btn" disabled={safePage <= 1}
            aria-label="Previous page" onClick={() => onPage(safePage - 1)}>
            <ChevronLeft size={19} />
          </button>
          <span className="pagination-pages">
            {Array.from({ length: pages }, (_, i) => i + 1).map(n => (
              <button key={n} type="button" aria-label={`Page ${n}`}
                aria-current={n === safePage ? 'page' : undefined}
                className={`pagination-page${n === safePage ? ' is-active' : ''}`}
                onClick={() => onPage(n)}>{n}</button>
            ))}
          </span>
          <span className="pagination-count" aria-hidden="true">{safePage} / {pages}</span>
          <button type="button" className="pagination-btn glass-btn" disabled={safePage >= pages}
            aria-label="Next page" onClick={() => onPage(safePage + 1)}>
            <ChevronRight size={19} />
          </button>
        </nav>
      )}
    </>
  )
}

const CONVERT_TOOLS = [
  { screen: 'tosvg', icon: Wand2, tint: 'green', title: 'PNG to SVG', sub: 'Trace a picture into clean paths' },
  { screen: 'svgtotgs', icon: Shapes, tint: 'violet', title: 'SVG to TGS', sub: 'Vector art into an animated sticker' },
  { screen: 'svgtools', icon: FileImage, tint: 'blue', title: 'SVG tools', sub: 'Shrink an SVG or export PNG' },
] as const

export function CreateScreen({ ctx }: { ctx: Ctx }) {
  return (
    <section className="page">
      <div className="page-head page-head-main">
        <h1>Create</h1>
        <p>Preset animations with your text or logo inside.</p>
      </div>
      <PresetBrowser ctx={ctx} />
      <h2 className="section-title section-title-accent">Convert</h2>
      <div className="card inset-list grouped-list">
        {CONVERT_TOOLS.map(tool => (
          <button key={tool.screen} type="button" className="inset-row" onClick={() => ctx.go(tool.screen)}>
            <span className={`row-icon tint-${tool.tint}`}><tool.icon size={18} /></span>
            <span className="row-text"><strong>{tool.title}</strong><small>{tool.sub}</small></span>
            <ChevronRight size={18} className="row-chevron" aria-hidden="true" />
          </button>
        ))}
      </div>
    </section>
  )
}
