import { readFileSync } from 'node:fs'
import React from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

/* Regression for the v5.1 "blank inside Telegram" bug: the gate rendered
   in a browser, but with initData present the app shell collapsed because
   the v5.1 CSS fixed html/body and set .app-shell{height:100%} while
   #root had no height, so the percentage resolved against an indefinite
   parent and the flex shell (absolute .view inside) collapsed to ~0.
   This test simulates the Telegram path (initData + themeParams +
   viewport) and renders the real App, plus guards the shell CSS. */

const store = new Map<string, string>()
const localStorageMock = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v) },
  removeItem: (k: string) => { store.delete(k) },
}

function installTelegramMock() {
  const noop = () => undefined
  const webApp = {
    version: '8.0',
    platform: 'android',
    initData: 'query_id=AAE&user=%7B%22id%22%3A1%7D&auth_date=1&hash=abc',
    initDataUnsafe: { user: { id: 1, first_name: 'Test', username: 'tester' } },
    colorScheme: 'dark',
    themeParams: {
      bg_color: '#17212b', text_color: '#ffffff', hint_color: '#708499',
      link_color: '#6ab3f3', button_color: '#5288c1', button_text_color: '#ffffff',
      secondary_bg_color: '#232e3c', header_bg_color: '#17212b',
      bottom_bar_bg_color: '#17212b', accent_text_color: '#6ab3f3',
      section_bg_color: '#17212b', section_header_text_color: '#6ab3f3',
      section_separator_color: '#101921', subtitle_text_color: '#708499',
      destructive_text_color: '#ec3942',
    },
    safeAreaInset: { top: 24, right: 0, bottom: 0, left: 0 },
    contentSafeAreaInset: { top: 48, right: 0, bottom: 0, left: 0 },
    viewportHeight: 700,
    viewportStableHeight: 700,
    isExpanded: true,
    ready: noop, expand: noop, lockOrientation: noop,
    disableVerticalSwipes: noop, setHeaderColor: noop, setBackgroundColor: noop,
    setBottomBarColor: noop, isVersionAtLeast: () => true,
    onEvent: noop, offEvent: noop,
    MainButton: { hide: noop, show: noop },
    SecondaryButton: { hide: noop, show: noop },
    BackButton: { hide: noop, show: noop, onClick: noop, offClick: noop },
    HapticFeedback: { impactOccurred: noop, notificationOccurred: noop, selectionChanged: noop },
  }
  const g = globalThis as Record<string, unknown>
  g.window = {
    Telegram: { WebApp: webApp },
    localStorage: localStorageMock,
    innerHeight: 700,
    innerWidth: 390,
    matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }),
    setTimeout, clearTimeout,
  }
  g.localStorage = localStorageMock
  g.document = {
    documentElement: { dataset: {}, style: { setProperty: noop, colorScheme: '' } },
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementsByTagName: () => [],
    getElementById: () => null,
    head: { appendChild: noop },
    addEventListener: noop, removeEventListener: noop,
    createElement: () => ({
      style: {}, setAttribute: noop, addEventListener: noop,
      getContext: () => ({ canvas: {}, fillRect: noop, clearRect: noop, measureText: () => ({ width: 0 }) }),
      width: 0, height: 0,
    }),
    body: { appendChild: noop },
  }
  g.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ sendConfigured: true }) }))
  return webApp
}

describe('app inside Telegram (mocked WebApp)', () => {
  it('renders the create home, not the gate and not blank', async () => {
    installTelegramMock()
    const { default: App } = await import('../src/App.js')
    const html = renderToString(React.createElement(App))
    expect(html).toContain('app-shell')
    expect(html).toContain('StickerForge')
    // v8.12.0: All | Free | Paid pill + pagination, no search bar,
    // only page 1 (8 cards) mounts.
    expect(html).toContain('All 21')
    expect(html).toContain('Free 17')
    expect(html).toContain('Paid 4')
    expect(html).toContain('preset-grid')
    expect(html).toContain('Duck Tag')
    expect(html).toContain('pagination')
    expect(html).not.toContain('Face Card')
    expect(html).not.toContain('search-field')
    expect(html).toContain('Inventory')
    expect(html).not.toContain('gate-card')
    expect(html.length).toBeGreaterThan(3000)
  })

  it('shell CSS cannot collapse: no fixed html/body, shell uses stable height var', () => {
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
    expect(css).not.toMatch(/html,\s*body\s*\{[^}]*position:\s*fixed/)
    expect(css).not.toMatch(/body\s*\{[^}]*touch-action:\s*none/)
    expect(css).toMatch(/\.app-shell\s*\{[^}]*height:\s*var\(--app-shell-height,\s*100dvh\)/)
    expect(css).toMatch(/#root\s*\{[^}]*height:/)
  })
})
