import { useState } from 'react'
import { ChevronRight, FileImage, Heart, Search, Shapes, Wand2 } from 'lucide-react'
import type { Ctx } from '../app/types'
import { PresetCard } from '../components/PresetCard'
import { BrandMark } from '../components/ui'
import { PRESETS, PRESET_CATEGORIES, type PresetCategory } from '../lib/presets'

/* Create home: compact head, spring category chips, 3-column preset
   grid (static previews, tap plays once), convert tools as inset rows.
   Library is the same grid with search, reached from the search field. */

export type Filter = 'all' | 'favourites' | PresetCategory

export function CategoryChips({ filter, setFilter, favourites }: {
  filter: Filter
  setFilter: (filter: Filter) => void
  favourites: number
}) {
  return (
    <div className="chip-row" role="tablist" aria-label="Preset categories">
      <button type="button" role="tab" aria-selected={filter === 'all'}
        className={`chip${filter === 'all' ? ' is-active' : ''}`} onClick={() => setFilter('all')}>
        All {PRESETS.length}
      </button>
      {PRESET_CATEGORIES.map(cat => (
        <button key={cat.id} type="button" role="tab" aria-selected={filter === cat.id}
          className={`chip${filter === cat.id ? ' is-active' : ''}`} onClick={() => setFilter(cat.id)}>
          {cat.name}
        </button>
      ))}
      <button type="button" role="tab" aria-selected={filter === 'favourites'}
        className={`chip${filter === 'favourites' ? ' is-active' : ''}`} onClick={() => setFilter('favourites')}>
        <Heart size={13} fill={filter === 'favourites' ? 'currentColor' : 'none'} /> Favourites{favourites ? ` ${favourites}` : ''}
      </button>
    </div>
  )
}

export function EmptyFavourites({ ctx }: { ctx: Ctx }) {
  return (
    <div className="card empty">
      <Heart size={28} />
      <strong>No favourites yet</strong>
      <p>Tap the heart on any preset to keep it here.</p>
      <button type="button" className="btn btn-primary" onClick={() => ctx.go('presets')}>Browse presets</button>
    </div>
  )
}

const CONVERT_TOOLS = [
  { screen: 'tosvg', icon: Wand2, tint: 'green', title: 'PNG to SVG', sub: 'Trace a picture into clean paths' },
  { screen: 'svgtotgs', icon: Shapes, tint: 'violet', title: 'SVG to TGS', sub: 'Vector art into an animated sticker' },
  { screen: 'svgtools', icon: FileImage, tint: 'blue', title: 'SVG tools', sub: 'Shrink an SVG or export PNG' },
] as const

export function CreateScreen({ ctx }: { ctx: Ctx }) {
  const [filter, setFilter] = useState<Filter>('all')
  const shown = PRESETS.filter(p =>
    filter === 'all' || (filter === 'favourites' ? ctx.favourites.includes(p.id) : p.category === filter))
  const activeCat = PRESET_CATEGORIES.find(c => c.id === filter)
  return (
    <section className="page">
      <div className="home-head">
        <div>
          <h1>Create</h1>
          <p>Preset animations with your text or logo inside.</p>
        </div>
        <BrandMark size={52} />
      </div>
      <button type="button" className="search-field search-entry" onClick={() => ctx.go('presets')}>
        <Search size={18} />
        <span>Search {PRESETS.length} presets</span>
      </button>
      <CategoryChips filter={filter} setFilter={setFilter} favourites={ctx.favourites.length} />
      <p className="cat-sub">{filter === 'favourites'
        ? 'Your starred presets, one tap away.'
        : activeCat
          ? activeCat.sub
          : 'Every preset, grouped by Characters, Badges & Gifts, Text & Lettering, Objects & Chat.'}</p>
      {shown.length ? (
        <div className="preset-grid-compact">
          {shown.map(p => <PresetCard key={p.id} preset={p} ctx={ctx} compact onClick={() => ctx.openPreset(p)} />)}
        </div>
      ) : <EmptyFavourites ctx={ctx} />}
      <h2 className="section-title">Convert</h2>
      <div className="card inset-list">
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

