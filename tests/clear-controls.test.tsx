import { readFileSync } from 'node:fs'
import React from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { PRESETS } from '../src/lib/presets.js'
import {
  LEGACY_CREATIONS_KEY, clearCreations, creationsStorageKey,
  loadCreations, saveCreations,
} from '../src/lib/inventory.js'
import { EditorScreen, confirmDestructive as editorConfirm } from '../src/screens/Editor.js'
import { ProfileScreen, confirmDestructive as profileConfirm } from '../src/screens/Profile.js'
import type { Ctx } from '../src/app/types.js'

/* Clear controls: clear text (+ secondary) and whole-sticker
   reset in the Editor, Clear Inventory in Profile Settings.
   Destructive colour, native Telegram confirm with fallbacks,
   controls only shown when there is something to clear, and
   inventory clearing scoped to the current Telegram user. */

const byId = (id: string) => PRESETS.find(p => p.id === id)!
const editorCtx = {
  tg: undefined, isAdmin: false, ownerFreeCreation: false,
  authHeaders: () => ({}), setNotice: () => undefined, setCta: () => undefined,
} as unknown as Ctx

function fakeStorage(seed: Record<string, string> = {}) {
  const map = new Map(Object.entries(seed))
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v) },
    removeItem: (k: string) => { map.delete(k) },
  }
}
const creation = (id: string) => ({ id, title: id, kind: 'TGS sticker', created: 1 })

function withWindow<T>(win: Record<string, unknown>, fn: () => T): T {
  ;(globalThis as Record<string, unknown>).window = win
  try { return fn() } finally { delete (globalThis as Record<string, unknown>).window }
}

describe('native destructive confirm with fallbacks', () => {
  it('showPopup carries cancel + destructive buttons; only confirm runs', () => {
    for (const confirm of [editorConfirm, profileConfirm]) {
      let params: any; let callback: ((id?: string) => void) | undefined
      const tg = {
        showPopup: (p: any, cb?: (id?: string) => void) => { params = p; callback = cb },
      } as any
      let calls = 0
      confirm(tg, { title: 'Clear?', message: 'Sure?', confirmText: 'Clear' }, () => { calls++ })
      expect(params.title).toBe('Clear?')
      expect(params.buttons).toEqual([
        { id: 'cancel', type: 'cancel', text: 'Cancel' },
        { id: 'confirm', type: 'destructive', text: 'Clear' },
      ])
      callback?.('cancel')
      expect(calls).toBe(0)
      callback?.(undefined)
      expect(calls).toBe(0)
      callback?.('confirm')
      expect(calls).toBe(1)
    }
  })

  it('falls back to showConfirm, then to window.confirm', () => {
    let calls = 0
    const tg = { showConfirm: (_m: string, cb?: (ok: boolean) => void) => cb?.(false) } as any
    editorConfirm(tg, { title: 'T', message: 'M', confirmText: 'Clear' }, () => { calls++ })
    expect(calls).toBe(0)
    tg.showConfirm = (_m: string, cb?: (ok: boolean) => void) => cb?.(true)
    editorConfirm(tg, { title: 'T', message: 'M', confirmText: 'Clear' }, () => { calls++ })
    expect(calls).toBe(1)
    // No Telegram methods (dev/browser): window.confirm decides.
    withWindow({ confirm: () => false }, () =>
      profileConfirm(undefined, { title: 'T', message: 'M', confirmText: 'Clear' }, () => { calls++ }))
    expect(calls).toBe(1)
    withWindow({ confirm: () => true }, () =>
      profileConfirm(undefined, { title: 'T', message: 'M', confirmText: 'Clear' }, () => { calls++ }))
    expect(calls).toBe(2)
    // A throwing native method still reaches the fallback.
    const broken = { showPopup: () => { throw new Error('old client') } } as any
    withWindow({ confirm: () => true }, () =>
      editorConfirm(broken, { title: 'T', message: 'M', confirmText: 'Clear' }, () => { calls++ }))
    expect(calls).toBe(3)
  })
})

describe('editor clear text + reset sticker', () => {
  it('clear text shows only with text; reset hidden at untouched defaults', () => {
    // Flag default words are empty: nothing to clear, nothing to reset.
    const flag = renderToString(<EditorScreen ctx={editorCtx} preset={byId('flag')} />)
    expect(flag).not.toContain('aria-label="Clear text"')
    expect(flag).not.toContain('Reset sticker')
    // Cube default word FORGE can be cleared, but the untouched
    // default design itself has nothing to reset.
    const cube = renderToString(<EditorScreen ctx={editorCtx} preset={byId('cube-text')} />)
    expect(cube).toContain('aria-label="Clear text"')
    expect(cube).toContain('clear-text-btn')
    expect(cube).not.toContain('Reset sticker')
  })

  it('reset restores every editable field and drops the result', () => {
    const editor = readFileSync(new URL('../src/screens/Editor.tsx', import.meta.url), 'utf8')
    const reset = editor.slice(editor.indexOf('const resetSticker'),
      editor.indexOf('const styleFor'))
    for (const line of [
      'setText(preset.defaultText)',
      "setSecondaryText(preset.secondary?.defaultText ?? '')",
      "setContent(preset.defaultContent ?? (preset.slotType === 'logo' ? 'logo' : 'text'))",
      'setLogoFile(null); setLogoSvg(\'\')',
      "setFontId(preset.defaultFontId ?? 'baloo-2'); setCustomFont(null)",
      'setColour(preset.defaultColour)',
      'setLogoColour(preset.logoDefaultColour ?? preset.defaultColour)',
      'setAccent(preset.defaultAccent)',
      "setGradient(false); setGradientTo('#38bdf8')",
      "setOutline(false); setOutlineWidth(6); setOutlineColour('#16202b')",
      'setPlacements({ text: { ...defaultPlacement }, logo: { ...defaultPlacement } })',
      "setShirtContent('keep'); setShirtText('')",
      "setShirtLogoFile(null); setShirtLogoSvg('')",
      "setShirtColour(preset.shirt?.defaultColour ?? '#ff57bb')",
      'setShirtPlacement({ ...defaultPlacement })',
      "setMode('normal'); setGentleMotion(false)",
      "setTarget('sticker')",
      'setResult(null)',
      "ctx.setNotice('Sticker reset to preset defaults.')",
    ]) expect(reset, line).toContain(line)
    // Resetting never destroys a payment or the Inventory.
    expect(reset).not.toContain('clearPaidRecord')
    expect(reset).not.toContain('setUnlock')
    expect(reset).not.toContain('setCreations')
    // Confirm first, and never while making/paying/tracing.
    expect(reset).toContain("title: 'Reset sticker?'")
    expect(reset).toContain('if (busy || paying || logoBusy || shirtLogoBusy) return')
    expect(editor).toContain('disabled={busy || paying || logoBusy || shirtLogoBusy}')
    // Shown only when something differs (broader than customised:
    // cleared default word / off-effect sub-settings still count).
    expect(editor).toContain('{hasEdits && (')
    const hasEdits = editor.slice(editor.indexOf('const hasEdits'),
      editor.indexOf('const clearText'))
    expect(hasEdits).toContain('Boolean(result)')
    expect(hasEdits).toContain('text !== preset.defaultText')
    expect(hasEdits).toContain('secondaryText !==')
    expect(hasEdits).toContain('placementChanged(placements.text)')
    expect(hasEdits).toContain('placementChanged(shirtPlacement)')
    // Clear text / secondary: confirmed, result dropped.
    expect(editor).toContain("title: 'Clear text?'")
    expect(editor).toContain("{text !== '' && (")
    expect(editor).toContain("{secondaryText !== '' && (")
    expect(editor).toContain('aria-label={`Clear ${preset.secondary.label}`}')
  })
})

describe('profile clear inventory', () => {
  const profileCtx = (creations: unknown[]) => ({
    tg: undefined, creations, isAdmin: false, theme: 'telegram',
    settings: { autoplay: false },
    go: () => undefined, setTheme: () => undefined,
    updateSettings: () => undefined, setCreations: () => undefined,
    setNotice: () => undefined,
  }) as unknown as Ctx

  it('row hidden when empty, shown with count in Settings when not', () => {
    const storage = fakeStorage()
    const empty = withWindow({ localStorage: storage }, () =>
      renderToString(<ProfileScreen ctx={profileCtx([])} />))
    expect(empty).not.toContain('Clear Inventory')
    const full = withWindow({ localStorage: storage }, () =>
      renderToString(<ProfileScreen ctx={profileCtx([creation('a'), creation('b')])} />))
    expect(full).toContain('Clear Inventory')
    expect(full).toContain('settings-clear-row')
    expect(full).toContain('2 creations on this device')
    // Inside the Settings card, after the Autoplay row.
    expect(full.indexOf('Autoplay previews')).toBeLessThan(full.indexOf('Clear Inventory'))
    expect(full.indexOf('Clear Inventory')).toBeLessThan(full.indexOf('settings-footnote'))
  })

  it('clearing empties only this user\'s scoped storage', () => {
    const storage = fakeStorage({
      [LEGACY_CREATIONS_KEY]: JSON.stringify([creation('legacy')]),
    })
    saveCreations(storage, 111, [creation('a'), creation('b')])
    saveCreations(storage, 222, [creation('c')])
    clearCreations(storage, 111)
    expect(loadCreations(storage, 111)).toEqual([])
    expect(storage.map.has(creationsStorageKey(111))).toBe(false)
    // The other account and the legacy key are untouched.
    expect(loadCreations(storage, 222).map(c => c.id)).toEqual(['c'])
    expect(storage.map.has(LEGACY_CREATIONS_KEY)).toBe(true)
    // Dev/no-user scope clears only its own key.
    saveCreations(storage, null, [creation('dev')])
    clearCreations(storage, null)
    expect(loadCreations(storage, null)).toEqual([])
    expect(loadCreations(storage, 222).map(c => c.id)).toEqual(['c'])
  })

  it('profile wiring: confirm, scoped clear, state emptied, notice', () => {
    const profile = readFileSync(new URL('../src/screens/Profile.tsx', import.meta.url), 'utf8')
    const clear = profile.slice(profile.indexOf('const clearInventory'),
      profile.indexOf('return (', profile.indexOf('const clearInventory')))
    expect(clear).toContain("title: 'Clear Inventory?'")
    expect(clear).toContain('This cannot be undone.')
    expect(clear).toContain('clearCloudInventory(ctx.tg, window.localStorage, telegramUserId(ctx.tg))')
    expect(clear).toContain('ctx.setCreations([])')
    expect(clear).toContain("ctx.setNotice('Inventory cleared.')")
    expect(profile).toContain('{ctx.creations.length > 0 && (')
  })

  it('clear/delete controls use Telegram destructive colour', () => {
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
    expect(css).toMatch(/\.clear-text-btn\s*\{[^}]*color: var\(--tg-theme-destructive-text-color, var\(--danger\)\)/)
    expect(css).toMatch(/\.reset-sticker-row \.row-text strong,\s*\.reset-sticker-icon \{ color: var\(--tg-theme-destructive-text-color, var\(--danger\)\); \}/)
    expect(css).toMatch(/\.settings-clear-row \.row-text strong \{\s*color: var\(--tg-theme-destructive-text-color, var\(--danger\)\);/)
    expect(css).toMatch(/\.settings-clear-tile \{[^}]*color: var\(--tg-theme-destructive-text-color, var\(--danger\)\);/)
  })
})
