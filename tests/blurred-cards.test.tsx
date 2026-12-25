import { readFileSync } from 'node:fs'
import React from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { PRESETS as CLIENT_PRESETS } from '../src/lib/presets.js'
import { PRESETS } from '../api/preset.js'
import { PresetCard, concealBlurredPreset, isBlurRevealed, revealBlurredPreset } from '../src/components/PresetCard.js'
import { isEditorBlurred, setEditorBlurred } from '../src/screens/Editor.js'
import type { Ctx } from '../src/app/types.js'

/* v8.6.1/v8.7.0: 18+ blur. Presets flagged `blurred` start
   concealed (blur + 18+ badge) on home/library; first preview tap
   reveals + plays once, playback stopping re-blurs automatically;
   editor preview starts blurred with an 18+ toggle mark; favourite
   never reveals; state is session-only. Club Dancer is the first
   (display rename of After Dark, id kept stable). */

const mockCtx = {
  favourites: [],
  settingsReady: false,
  settings: { autoplay: true },
  toggleFavourite: () => undefined,
  authHeaders: () => ({}),
} as unknown as Ctx

describe('18+ blurred preset flag', () => {
  it('club dancer: renamed display, stable id, blurred, adult only', () => {
    const client = CLIENT_PRESETS.find(p => p.id === 'after-dark')!
    expect(client.name).toBe('Club Dancer')
    expect(client.category).toBe('adult')
    expect(client.blurred).toBe(true)
    // Every adult preset is blurred; nothing outside 18+ is.
    for (const p of CLIENT_PRESETS) {
      if (p.category === 'adult') expect(p.blurred, p.id).toBe(true)
      else expect(p.blurred, p.id).toBeFalsy()
    }
    // Client/server metadata mirror (names + blur flag).
    expect(CLIENT_PRESETS.map(p => p.name)).toEqual(PRESETS.map(p => p.name))
    expect(CLIENT_PRESETS.map(p => Boolean(p.blurred))).toEqual(PRESETS.map(p => Boolean(p.blurred)))
  })

  it('card starts blurred with 18+ badge; normal card does not', () => {
    const dancer = CLIENT_PRESETS.find(p => p.id === 'after-dark')!
    const html = renderToString(<PresetCard preset={dancer} ctx={mockCtx} onClick={() => undefined} />)
    expect(html).toContain('preset-card-stage is-blurred')
    expect(html).toContain('preset-blur-badge')
    expect(html).toContain('18+')
    expect(html).toContain('Club Dancer')
    expect(html).toContain('Open Club Dancer editor')
    expect(html).toContain('Favourite Club Dancer')

    const flag = CLIENT_PRESETS.find(p => p.id === 'flag')!
    const plain = renderToString(<PresetCard preset={flag} ctx={mockCtx} onClick={() => undefined} />)
    expect(plain).not.toContain('is-blurred')
    expect(plain).not.toContain('preset-blur-badge')
  })

  it('reveal is session state; conceal (playback stop) re-blurs', () => {
    expect(isBlurRevealed('future-adult-preset')).toBe(false)
    revealBlurredPreset('future-adult-preset')
    expect(isBlurRevealed('future-adult-preset')).toBe(true)
    concealBlurredPreset('future-adult-preset')
    expect(isBlurRevealed('future-adult-preset')).toBe(false)
  })

  it('editor blur defaults on, toggles per session', () => {
    expect(isEditorBlurred('future-adult-preset')).toBe(true)
    setEditorBlurred('future-adult-preset', false)
    expect(isEditorBlurred('future-adult-preset')).toBe(false)
    setEditorBlurred('future-adult-preset', true)
    expect(isEditorBlurred('future-adult-preset')).toBe(true)
    const editor = readFileSync(new URL('../src/screens/Editor.tsx', import.meta.url), 'utf8')
    expect(editor).toContain("preset.blurred && editorBlurred ? ' is-blurred' : ''")
    expect(editor).toContain('preset-blur-badge editor-blur-toggle')
    expect(editor).toContain('Turn off 18+ preview blur')
    expect(editor).toContain('Turn on 18+ preview blur')
    expect(editor).toContain('onClick={toggleEditorBlur}>18+</button>')
  })

  it('tap wiring: reveal+play first, open second, favourite/hover/autoplay safe', () => {
    const preview = readFileSync(new URL('../src/components/Preview.tsx', import.meta.url), 'utf8')
    const card = readFileSync(new URL('../src/components/PresetCard.tsx', import.meta.url), 'utf8')
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
    // First tap: reveal then play once; accessible label says so.
    expect(preview).toContain('if (concealed) { onReveal?.(); e.stopPropagation(); player.playOnce() }')
    expect(preview).toContain('Reveal 18+ preview of ${label} and play it once')
    // Tap while revealed opens the editor; playback stop re-blurs.
    expect(preview).toContain('else if (onTapOpen) { e.stopPropagation(); onTapOpen() }')
    expect(card).toContain('onTapOpen={preset.blurred && revealed ? onClick : undefined}')
    expect(preview).toContain('if (wasPlaying) onPlayEndRef.current?.()')
    expect(card).toContain('onPlayEnd={() => { if (preset.blurred) { concealBlurredPreset(preset.id); setRevealed(false) } }}')
    // Hover never reveals/plays a concealed (or revealed-blurred) card.
    expect(preview).toContain("mode === 'card' && !concealed && !onTapOpen ? player.playOnce : undefined")
    // No autoplay on blurred presets: nothing moves behind the
    // blur and reveal playback always ends (then re-blurs).
    expect(card).toContain('autoplay={ctx.settings.autoplay && !preset.blurred}')
    // Favourite toggles without revealing.
    expect(card).toContain('e.stopPropagation(); ctx.toggleFavourite(preset.id)')
    expect(card).not.toContain('toggleFavourite(preset.id); revealBlurredPreset')
    // Blur hides detail and edges; badge is a real pill.
    expect(css).toMatch(/\.preset-card-stage\.is-blurred \.preset-preview, \.preset-stage\.is-blurred \.preset-preview \{\s*filter: blur\(22px\)/)
    expect(css).toContain('transform: scale(1.15)')
    expect(css).toMatch(/\.preset-blur-badge \{/)
    expect(css).toContain('button.preset-blur-badge.editor-blur-toggle')
  })
})
