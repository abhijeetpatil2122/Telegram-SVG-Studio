import type { PresetCategory, PresetDef } from './presets'

/* v8.12.0 browse separation: All | Free | Paid pill tabs + category
   filter (3-dot menu) + pagination. Pure logic here so filtering,
   page maths and slide direction are unit-testable; the shell owns
   the state so returning from the editor restores it exactly. */

export type PriceTab = 'all' | 'free' | 'paid'
export type CategoryFilter = 'all' | 'favourites' | PresetCategory

export const PRICE_TABS: Array<{ value: PriceTab; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'free', label: 'Free' },
  { value: 'paid', label: 'Paid' },
]

/** 8 cards = 4 rows of 2; only the current page mounts, so only
    its previews fetch/render (low-end smoothness). */
export const PAGE_SIZE = 8

export type BrowseState = {
  tab: PriceTab
  filter: CategoryFilter
  page: number
}

export const DEFAULT_BROWSE: BrowseState = { tab: 'all', filter: 'all', page: 1 }

export function filterPresets(
  presets: PresetDef[],
  tab: PriceTab,
  filter: CategoryFilter,
  favourites: string[],
): PresetDef[] {
  return presets.filter(p =>
    (tab === 'all' || (tab === 'paid' ? Boolean(p.paid) : !p.paid))
    && (filter === 'all'
      || (filter === 'favourites' ? favourites.includes(p.id) : p.category === filter)))
}

export function pageCount(total: number, pageSize = PAGE_SIZE): number {
  return Math.max(1, Math.ceil(total / pageSize))
}

export function clampPage(page: number, total: number, pageSize = PAGE_SIZE): number {
  return Math.min(pageCount(total, pageSize), Math.max(1, Math.floor(page) || 1))
}

export function pageSlice<T>(items: T[], page: number, pageSize = PAGE_SIZE): T[] {
  const safe = clampPage(page, items.length, pageSize)
  return items.slice((safe - 1) * pageSize, safe * pageSize)
}

/** Slide direction for tab/page changes: moving to a later tab or
    page slides content in from the right, earlier from the left. */
export function slideDirection(fromIndex: number, toIndex: number): 'from-right' | 'from-left' | 'none' {
  if (toIndex > fromIndex) return 'from-right'
  if (toIndex < fromIndex) return 'from-left'
  return 'none'
}

export function tabIndex(tab: PriceTab): number {
  return PRICE_TABS.findIndex(t => t.value === tab)
}
