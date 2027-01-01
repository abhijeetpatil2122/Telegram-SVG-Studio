import { readFileSync } from 'node:fs'
import React from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { PRESETS, type PresetDef } from '../src/lib/presets.js'
import {
  EditorScreen, isPresetCustomised, presetContentInclusion,
  type EditorDesignState,
} from '../src/screens/Editor.js'
import type { Ctx } from '../src/app/types.js'

/* Untouched-default gate + both text/logo customisation.
   Default preset: no Buy/Create CTA and no hint line until
   something meaningful changes (paid and free). slotType 'both':
   words and logo are independent — switching the Words/Logo
   editing focus resets neither, and params carry both when both
   are set (Operator Duck two-step words + logo step). */

const placement = () => ({ size: 100, dx: 0, dy: 0, rotation: 0 })

function defaultDesign(preset: PresetDef): EditorDesignState {
  return {
    text: preset.defaultText,
    secondaryText: preset.secondary?.defaultText ?? '',
    logoSvg: '',
    fontId: preset.defaultFontId ?? 'baloo-2',
    hasCustomFont: false,
    colour: preset.defaultColour,
    logoColour: preset.logoDefaultColour ?? preset.defaultColour,
    accent: preset.defaultAccent,
    gradient: false,
    gradientTo: '#38bdf8',
    outline: false,
    outlineWidth: 6,
    outlineColour: '#16202b',
    placements: { text: placement(), logo: placement() },
    mode: 'normal',
    gentleMotion: false,
    shirtContent: 'keep',
    shirtText: '',
    shirtLogoSvg: '',
    shirtColour: preset.shirt?.defaultColour ?? '#ff57bb',
    shirtPlacement: placement(),
  }
}

const byId = (id: string) => PRESETS.find(p => p.id === id)!
const LOGO = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="40"/></svg>'

describe('untouched default cannot be bought/created', () => {
  it('every preset starts uncustomised (paid and free alike)', () => {
    for (const preset of PRESETS) {
      expect(isPresetCustomised(preset, defaultDesign(preset)), preset.id).toBe(false)
    }
    expect(byId('flag').paid).toBe(true)
    expect(byId('operator-duck').paid).toBe(true)
    expect(byId('cube-text').paid).toBeFalsy()
  })

  it('meaningful changes unlock: words, logo, colour, font, placement, mode', () => {
    const flag = byId('flag')
    expect(isPresetCustomised(flag, { ...defaultDesign(flag), text: 'VIP' })).toBe(true)
    expect(isPresetCustomised(flag, { ...defaultDesign(flag), logoSvg: LOGO })).toBe(true)
    // Style-only on empty content builds the exact original: locked.
    expect(isPresetCustomised(flag, { ...defaultDesign(flag), colour: '#000000' })).toBe(false)
    expect(isPresetCustomised(flag, { ...defaultDesign(flag), fontId: 'anton' })).toBe(false)
    expect(isPresetCustomised(flag, { ...defaultDesign(flag), hasCustomFont: true })).toBe(false)
    const moved = defaultDesign(flag)
    moved.placements.logo = { size: 120, dx: 5, dy: 0, rotation: 0 }
    expect(isPresetCustomised(flag, moved)).toBe(false)
    const cube = byId('cube-text')
    expect(isPresetCustomised(cube, { ...defaultDesign(cube), accent: '#000000' })).toBe(true)
    expect(isPresetCustomised(cube, { ...defaultDesign(cube), gradient: true })).toBe(true)
    const angry = byId('angry-duck')
    expect(isPresetCustomised(angry, { ...defaultDesign(angry), mode: 'push' })).toBe(true)
    const face = byId('face-card')
    expect(isPresetCustomised(face, { ...defaultDesign(face), gentleMotion: true })).toBe(true)
    const dev = byId('developer-saying')
    expect(isPresetCustomised(dev, {
      ...defaultDesign(dev), shirtContent: 'text', shirtText: 'DEV',
    })).toBe(true)
    expect(isPresetCustomised(dev, {
      ...defaultDesign(dev), shirtContent: 'logo', shirtLogoSvg: LOGO,
    })).toBe(true)
  })

  it('no-op edits do not unlock', () => {
    const cube = byId('cube-text')
    // Clearing the default word falls back to it server-side.
    expect(isPresetCustomised(cube, { ...defaultDesign(cube), text: '' })).toBe(false)
    expect(isPresetCustomised(cube, { ...defaultDesign(cube), text: '  FORGE  ' })).toBe(false)
    // Gradient sub-setting while the effect is off changes nothing.
    expect(isPresetCustomised(cube, { ...defaultDesign(cube), gradientTo: '#000000' })).toBe(false)
    const dev = byId('developer-saying')
    // Shirt colour while keeping the original print changes nothing.
    expect(isPresetCustomised(dev, { ...defaultDesign(dev), shirtColour: '#000000' })).toBe(false)
    expect(isPresetCustomised(dev, {
      ...defaultDesign(dev), shirtContent: 'text', shirtText: '   ',
    })).toBe(false)
  })

  it('CTA hidden (no hint line) until customised; paid unlock excepted', () => {
    const editor = readFileSync(new URL('../src/screens/Editor.tsx', import.meta.url), 'utf8')
    expect(editor).toContain('const awaitingCustomisation = !customised && !unlockToken')
    expect(editor).toContain('hidden: awaitingCustomisation')
    expect(editor).toContain('disabled: awaitingCustomisation || logoBusy || shirtLogoBusy')
    // No customise-first hint line or label anywhere (v8.14.7).
    expect(editor).not.toContain('Customise something first')
    expect(editor).not.toContain('Customise first to create')
    // Defence in depth behind the hidden CTA.
    expect(editor).toContain('if (!customised && !token)')
    expect(editor).toContain('if (!customised && !unlockToken)')
    // Shell keeps the bar mounted and glides it in/out.
    const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
    expect(app).toContain("cta.hidden ? ' is-hidden' : ''")
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
    expect(css).toContain('.action-bar.is-hidden')
    expect(css).toContain('pointer-events: none')
    // Remove logo + line-remove use Telegram destructive colour.
    expect(editor).toContain('chip chip-danger')
    expect(css).toContain('.chip-danger')
    expect(css).toContain('.line-remove { color: var(--tg-theme-destructive-text-color, var(--danger)); }')
    // Convert already disables its CTA without a file — left as-is.
    const convert = readFileSync(new URL('../src/screens/Convert.tsx', import.meta.url), 'utf8')
    expect(convert).toContain('disabled: !file')
  })

  it('default paid and free editors render no customise-first hint', () => {
    const ctx = {
      tg: undefined, isAdmin: false, ownerFreeCreation: false,
      authHeaders: () => ({}), setNotice: () => undefined, setCta: () => undefined,
    } as unknown as Ctx
    for (const id of ['flag', 'cube-text', 'operator-duck']) {
      const html = renderToString(<EditorScreen ctx={ctx} preset={byId(id)} />)
      expect(html, id).not.toContain('Customise something first')
    }
    const operator = renderToString(<EditorScreen ctx={ctx} preset={byId('operator-duck')} />)
    expect(operator).toContain('Set words, a logo, or both')
  })
})

describe('both text+logo presets customise both at once', () => {
  it('operator duck: two-step words plus logo are all included', () => {
    const operator = byId('operator-duck')
    const both = {
      ...defaultDesign(operator), text: 'Big News', secondaryText: 'Out Now', logoSvg: LOGO,
    }
    expect(presetContentInclusion(operator, both))
      .toEqual({ includeText: true, includeLogo: true, both: true })
    // Step 2 alone + logo also counts as both.
    expect(presetContentInclusion(operator, {
      ...defaultDesign(operator), secondaryText: 'Out Now', logoSvg: LOGO,
    }).both).toBe(true)
    // Logo alone keeps the original steps; words alone keep the logo step.
    expect(presetContentInclusion(operator, { ...defaultDesign(operator), logoSvg: LOGO }))
      .toEqual({ includeText: false, includeLogo: true, both: false })
    expect(presetContentInclusion(operator, { ...defaultDesign(operator), text: 'Big News' }))
      .toEqual({ includeText: true, includeLogo: false, both: false })
  })

  it('all slotType both presets include both when both are set', () => {
    for (const preset of PRESETS.filter(p => p.slotType === 'both')) {
      const design = { ...defaultDesign(preset), text: 'HELLO', logoSvg: LOGO }
      expect(presetContentInclusion(preset, design).both, preset.id).toBe(true)
      expect(isPresetCustomised(preset, design), preset.id).toBe(true)
    }
  })

  it('untouched default words do not ride along with a logo', () => {
    const cube = byId('cube-text') // defaultText FORGE
    expect(presetContentInclusion(cube, { ...defaultDesign(cube), logoSvg: LOGO }))
      .toEqual({ includeText: false, includeLogo: true, both: false })
    // Tuning the words' font/placement opts the default word in.
    expect(presetContentInclusion(cube, {
      ...defaultDesign(cube), logoSvg: LOGO, fontId: 'anton',
    }).both).toBe(true)
    const tuned = { ...defaultDesign(cube), logoSvg: LOGO }
    tuned.placements.text = { size: 80, dx: 0, dy: 0, rotation: 0 }
    expect(presetContentInclusion(cube, tuned).both).toBe(true)
    // Clearing set words drops the text side again.
    expect(presetContentInclusion(cube, {
      ...defaultDesign(cube), text: '', logoSvg: LOGO,
    }).both).toBe(false)
  })

  it('params carry both contents and both placements; focus switch resets nothing', () => {
    const editor = readFileSync(new URL('../src/screens/Editor.tsx', import.meta.url), 'utf8')
    // Both contents sent regardless of editing focus.
    expect(editor).toContain("content: bothIncluded ? 'both' : includeLogo ? 'logo' : 'text'")
    expect(editor).toContain("logoSvg: preset.slotType !== 'text' && logoSvg ? logoSvg : undefined")
    expect(editor).toContain('{ includeText: true, includeLogo: true, textStyle, logoStyle }')
    expect(editor).toContain('const textStyle = styleFor(placements.text, colour)')
    expect(editor).toContain('const logoStyle = styleFor(placements.logo, preset.logoDefaultColour ? logoColour : colour)')
    // Single-content params keep the legacy shape (paid signatures).
    expect(editor).toContain('...(bothIncluded')
    // Switching focus only sets focus — no text/logo/font reset.
    const segmented = editor.slice(editor.indexOf("preset.slotType === 'both'"),
      editor.indexOf("content === 'text' && preset.slotType !== 'logo' ? ("))
    expect(segmented).toContain('setContent(next)')
    expect(segmented).not.toContain('setText(')
    expect(segmented).not.toContain('setLogoSvg(')
    expect(segmented).not.toContain('setPlacements(')
    expect(editor).toContain('Words and logo are both included — switching keeps both.')
    // Either side can be dropped again explicitly.
    expect(editor).toContain('Remove logo')
    // Secondary (Operator step 2) stays editable when both included.
    expect(editor).toContain("(content === 'text' || bothIncluded) && preset.slotType !== 'logo'")
    // Restored paid both-design reads both placements back.
    expect(editor).toContain('restoredDesign.textStyle')
    expect(editor).toContain('restoredDesign.logoStyle')
  })
})

describe('v8.14.10 New Year Duck locked year + tummy customisation gate', () => {
  it('unchanged year hides CTA; changed year pops it; style tweaks do not', () => {
    const preset = byId('new-year-duck')
    expect(preset.lockedStyle).toBe(true)
    expect(isPresetCustomised(preset, defaultDesign(preset))).toBe(false)
    expect(isPresetCustomised(preset, { ...defaultDesign(preset), text: '2026' })).toBe(true)
    expect(isPresetCustomised(preset, { ...defaultDesign(preset), text: '' })).toBe(false)
    // Tummy text alone (year untouched) also pops Create.
    expect(isPresetCustomised(preset,
      { ...defaultDesign(preset), secondaryText: 'Paradox' })).toBe(true)
    expect(preset.secondary?.label).toBe('Tummy text')
    const tweaked = { ...defaultDesign(preset), colour: '#ff0000', fontId: 'anton' }
    tweaked.placements.text = { size: 150, dx: 20, dy: 20, rotation: 20 }
    expect(isPresetCustomised(preset, tweaked)).toBe(false)
    const editor = readFileSync(new URL('../src/screens/Editor.tsx', import.meta.url), 'utf8')
    // Tummy customisation sections exist and are labelled as
    // tummy-only; the year has no style controls.
    expect(editor).toContain('Tummy typeface')
    expect(editor).toContain('Tummy text colour')
    expect(editor).toContain('Tummy fit & placement')
    expect(editor).not.toContain('!preset.lockedStyle &&')
  })
})
