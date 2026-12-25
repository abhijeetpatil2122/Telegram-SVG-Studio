/* StickerForge themes. "Telegram" follows themeParams exactly (solid
   colours, no gradient standing in for the theme); the rest are our own,
   shown as colour-preview cards in Profile. Token values live in
   styles/tokens.css under [data-sf-theme=...]. */

export type ThemeName = 'telegram' | 'paper' | 'midnight' | 'ocean' | 'rose' | 'forest' | 'mono'

export type ThemeDef = {
  value: ThemeName
  name: string
  hint: string
  bg: string
  card: string
  accent: string
  text: string
}

export const THEMES: ThemeDef[] = [
  { value: 'telegram', name: 'Telegram', hint: 'Follows your Telegram theme', bg: '#eceaf4', card: '#ffffff', accent: '#2f7bff', text: '#16161a' },
  { value: 'paper', name: 'Paper', hint: 'Warm paper, terracotta ink', bg: '#f6f0e4', card: '#fffdf6', accent: '#c7512c', text: '#33241a' },
  { value: 'midnight', name: 'Midnight', hint: 'Deep plum night', bg: '#1d1226', card: '#2c1c3d', accent: '#ff5c9e', text: '#ffeef8' },
  { value: 'ocean', name: 'Ocean', hint: 'Deep sea teal', bg: '#07222b', card: '#0d3340', accent: '#2dd4bf', text: '#e6fffb' },
  { value: 'rose', name: 'Rose', hint: 'Soft rose light', bg: '#fbeef2', card: '#ffffff', accent: '#d6336c', text: '#3d1626' },
  { value: 'forest', name: 'Forest', hint: 'Pine dark green', bg: '#0f2018', card: '#1a3325', accent: '#4ade80', text: '#ecfdf3' },
  { value: 'mono', name: 'Mono', hint: 'Pure black and white', bg: '#111113', card: '#1e1e21', accent: '#f5f5f7', text: '#f5f5f7' },
]

export function themeFromStorage(raw: string | null): ThemeName {
  if (raw === 'sheet') return 'paper' // v4.1 names renamed in v4.2
  if (raw === 'arcade') return 'midnight'
  return THEMES.some(t => t.value === raw) ? (raw as ThemeName) : 'telegram'
}
