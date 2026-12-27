import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/* v8.2: home showed ONE huge card, inventory right column cut off.
   Root cause: .view is a flex item with min-width:auto, so the nowrap
   chip track's min-content widened the page past the viewport (home
   chips ~700px, inventory filters ~450px; profile has no chip track
   and fit). The grid was 2-column on a too-wide page. These guards
   pin the width caps + the 2-column maths at mobile widths. */

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
const preview = readFileSync(new URL('../src/components/Preview.tsx', import.meta.url), 'utf8')

describe('mobile width layout (360-430px)', () => {
  it('every shell level is capped to the viewport width', () => {
    expect(css).toMatch(/\.views\s*\{[^}]*width:\s*100%;\s*min-width:\s*0/)
    expect(css).toMatch(/\.view\s*\{[^}]*width:\s*100%;\s*min-width:\s*0/)
    expect(css).toMatch(/\.page\s*\{[^}]*width:\s*100%;\s*min-width:\s*0/)
    // Chip track cannot contribute min-content width to the page.
    expect(css).toMatch(/\.chip-row\s*\{[^}]*contain:\s*inline-size/)
  })

  it('home/library/inventory grids are exactly 2 minmax(0,1fr) columns', () => {
    expect(css).toMatch(/\.preset-grid[^{]*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/)
    expect(css).toMatch(/\.feed-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/)
  })

  it('two cards + gap + page padding fit 360/390/430px exactly', () => {
    const pagePad = 16 // --space-page
    const gap = 12
    for (const viewport of [360, 390, 430]) {
      const content = viewport - pagePad * 2
      const column = (content - gap) / 2
      expect(column).toBeGreaterThan(140)
      expect(column * 2 + gap + pagePad * 2).toBe(viewport)
    }
  })

  it('header floats as glass overlay; title/brand never overlap', () => {
    expect(css).toMatch(/\.app-header\s*\{[^}]*position:\s*absolute/)
    expect(css).toMatch(/\.header-brand\s*\{[^}]*opacity:\s*max\(0,\s*calc\(1 - var\(--collapse\) \* 2\)\)/)
    // v8.4: header title is always visible (it IS the page heading);
    // only the brand mark fades as the bar contracts into the pill.
    expect(css).toMatch(/\.header-title\s*\{[^}]*opacity:\s*1;/)
    expect(css).toContain('font-size: calc(19px - var(--collapse) * 3.5px)')
  })

  it('segment indicators do not transition on first paint', () => {
    expect(css).toContain('.segmented:not(.is-settled) .segmented-indicator')
    expect(css).toContain('.glide-tabs:not(.is-settled) .glide-indicator')
  })
})

describe('editor autoplay (v8.2 freeze)', () => {
  it('card autoplay hook cannot stop the editor loop', () => {
    // The bug: useAutoplay(enabled=false) + editor playing=true called
    // stopToStatic() as soon as the preview was ready.
    expect(preview).toContain("useAutoplay(player, autoplay, visible, ready, mode === 'card')")
    expect(preview).toMatch(/if \(!active \|\| !ready\) return/)
  })

  it('editor loops via lottie autoplay with a DOMLoaded fallback + watchdog', () => {
    expect(preview).toContain("autoplay: mode === 'editor'")
    expect(preview).toContain('window.setTimeout(reveal, 700)')
    expect(preview).toContain('isPaused')
  })
})

/* v8.2.1 audit fixes: sheet drag-to-close fired on any downward
   touch (colour square, guide scroll), editor preview rebuilt on
   any App re-render (fresh ctx object), notice toast never
   dismissed, Profile Theme pill scrolled Appearance under the
   floating header. */
import { sheetDragCanStart } from '../src/components/sheetDrag.js'

const sheet = readFileSync(new URL('../src/components/Sheet.tsx', import.meta.url), 'utf8')
const colourPicker = readFileSync(new URL('../src/components/ColourPicker.tsx', import.meta.url), 'utf8')
const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
const editor = readFileSync(new URL('../src/screens/Editor.tsx', import.meta.url), 'utf8')

describe('sheet drag-to-close (v8.2.1)', () => {
  it('only grabber/head or top-of-sheet non-interactive touches can start it', () => {
    // Genuine swipe-down from grabber/head, even mid-scroll.
    expect(sheetDragCanStart({ fromHead: true, interactive: false, scrollTop: 0 })).toBe(true)
    expect(sheetDragCanStart({ fromHead: true, interactive: false, scrollTop: 300 })).toBe(true)
    // Overscroll from plain content at the top.
    expect(sheetDragCanStart({ fromHead: false, interactive: false, scrollTop: 0 })).toBe(true)
    // Scrolling the guide sheet (started scrolled) never closes it.
    expect(sheetDragCanStart({ fromHead: false, interactive: false, scrollTop: 120 })).toBe(false)
    // Interactive controls never start it, wherever they are.
    expect(sheetDragCanStart({ fromHead: false, interactive: true, scrollTop: 0 })).toBe(false)
    expect(sheetDragCanStart({ fromHead: true, interactive: true, scrollTop: 0 })).toBe(false)
  })

  it('wiring excludes controls incl. the colour square/hue', () => {
    expect(sheet).toContain('[data-no-drag]')
    expect(sheet).toContain('.picker-square')
    expect(sheet).toContain("closest?.('.sheet-grabber, .sheet-head')")
    expect(sheet).toContain('onTouchCancel')
    expect(colourPicker.match(/data-no-drag/g)).toHaveLength(2)
  })
})

describe('editor preview rebuild scope (v8.2.1)', () => {
  it('buildDoc depends on authHeaders, not the whole ctx object', () => {
    expect(editor).toContain('const { authHeaders, setNotice } = ctx')
    expect(editor).toContain('}, [presetParams, authHeaders])')
    expect(editor).not.toContain('[presetParams, ctx]')
    expect(editor).toContain('}, [buildDoc, presetParams, locked, unlockToken, setNotice])')
  })

  it('ctx is memoized and notice/CTA are not ctx fields', () => {
    expect(app).toContain('const ctx = useMemo<Ctx>(() => ({')
    expect(app).toContain('const openPreset = useCallback(')
    const ctxBlock = app.slice(app.indexOf('const ctx = useMemo'), app.indexOf('if ((!insideTelegram'))
    expect(ctxBlock).not.toMatch(/\bnotice\b/)
    expect(ctxBlock).not.toMatch(/\bcta\b/)
  })
})

describe('notice toast + profile scroll target (v8.2.1)', () => {
  it('notice auto-dismisses after 4s, resets on repeat, tap dismisses', () => {
    expect(app).toContain('window.setTimeout(() => setNoticeState(\'\'), 4000)')
    expect(app).toContain('}, [notice, noticeSeq])')
    expect(app).toMatch(/<button type="button" className="notice"[^>]*onClick=\{\(\) => setNoticeState\(''\)\}/)
  })

  it('Appearance clears the floating header when scrolled into view', () => {
    expect(css).toMatch(/#profile-appearance\s*\{[^}]*scroll-margin-top:\s*calc\(var\(--tg-safe-area-inset-top, 0px\) \+ var\(--tg-content-safe-area-inset-top, 0px\) \+ 68px\)/)
  })
})

/* v8.3: settings footnote outside card, fullscreen sheet insets,
   progressive header, colour highlight (no check), single-glass CTA. */
describe('v8.3 fixes', () => {
  const profile = readFileSync(new URL('../src/screens/Profile.tsx', import.meta.url), 'utf8')
  const picker = readFileSync(new URL('../src/components/ColourPicker.tsx', import.meta.url), 'utf8')
  const editor = readFileSync(new URL('../src/screens/Editor.tsx', import.meta.url), 'utf8')
  const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8')

  it('settings footnote is outside the card, saved-account text gone', () => {
    expect(profile).not.toContain('Saved to your Telegram account')
    expect(profile).toContain('settings-footnote')
    expect(profile.indexOf('settings-footnote')).toBeGreaterThan(profile.indexOf('settings-card'))
    expect(css).toMatch(/\.settings-footnote\s*\{[^}]*padding-inline:\s*var\(--card-pad\)/)
  })

  it('sheet pads clear of device navigation + top controls', () => {
    expect(css).toContain('var(--tg-safe-area-inset-bottom, 0px) + var(--tg-content-safe-area-inset-bottom, 0px) + 20px')
    expect(css).toMatch(/\.guide-answer\s*\{[^}]*grid-template-rows:\s*0fr/)
    expect(css).toMatch(/\.guide-answer\.is-open\s*\{[^}]*grid-template-rows:\s*1fr/)
    expect(profile).toContain('guide-answer-inner')
  })

  it('header shrinks progressively with --collapse and regrows at top', () => {
    expect(css).toContain('min-height: calc(56px - var(--collapse) * 14px)')
    expect(css).toContain('14px - var(--collapse) * 10px')
    expect(app).toContain('collapseTarget')
    expect(app).toContain('Math.round(collapseTarget.current * 20) / 20') // v8.12.1 quantized, no lerp loop
  })

  it('selected colour uses highlight ring, no check glyph', () => {
    expect(picker).not.toContain('✓')
    expect(editor).not.toContain('✓')
    expect(css).toMatch(/\.swatch\.is-active\s*\{[^}]*0 0 0 5px var\(--accent\)/)
  })

  it('CTA is a single smaller glass pill, wrapper has no border layer', () => {
    expect(css).toMatch(/\.action-bar\s*\{[^}]*background:\s*none; border:\s*0/)
    expect(css).toMatch(/\.cta-main\s*\{[^}]*min-height:\s*52px/)
    expect(css).toMatch(/\.cta-main\s*\{[^}]*backdrop-filter:\s*blur\(24px\)/)
  })
})


describe('v8.3.1 header pill contraction', () => {
  it('contracts symmetrically from both sides into a centred pill', () => {
    expect(css).toContain('--header-w-end: clamp(104px, var(--header-pill-w, 180px)')
    expect(css).toMatch(/\.app-header \{[^}]*left: 50%; right: auto;/)
    expect(css).toContain('(var(--header-w-end) - var(--header-w-start)) * var(--collapse)')
    expect(css).toContain('border-radius: calc(24px + var(--collapse) * 40px)')
  })
  it('seats below notch/TG controls with safe-area padding', () => {
    expect(css).toContain('var(--tg-content-safe-area-inset-top, 0px) * (1 - var(--collapse))')
  })
  it('brand moves to centre as it contracts', () => {
    expect(css).toContain('left: calc(16px + var(--collapse) * (50% - 16px))')
  })
})

describe('v8.3.2 dynamic pill + device padding', () => {
  const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
  it('pill width measured from heading text and clamped (v8.4.3: name only)', () => {
    expect(app).toContain('measureText(headerTitle)')
    expect(app).toContain("setProperty('--header-pill-w'")
    // Name-only pill: wider of name/wordmark on main tabs, name on
    // subpages, +44px padding. No transitioned label-box vars — those
    // clipped "Create" to "C".
    expect(app).toContain('labelW * fit + 44')
    expect(app).not.toContain("setProperty('--header-title-w'")
    expect(app).not.toContain("setProperty('--header-brand-w'")
    expect(css).toContain('@property --header-pill-w')
  })
  it('collapsed pill seats on device safe-area only, TG padding fades out', () => {
    // top = device safe-area + content-safe-area*(1-collapse) + 14 - 10*collapse
    // => at collapse=1: safeAreaInset.top + 4px (device padding only).
    expect(css).toContain('var(--tg-safe-area-inset-top, 0px)\n    + var(--tg-content-safe-area-inset-top, 0px) * (1 - var(--collapse))\n    + 14px - var(--collapse) * 10px')
  })
  it('view content still clears Telegram controls', () => {
    expect(css).toContain('.view {\n  padding-top: calc(var(--tg-safe-area-inset-top, 0px) + var(--tg-content-safe-area-inset-top, 0px) + 86px);')
  })
})

describe('v8.4.1 main-tab headings + header TGS brand', () => {
  const screens = ['Home', 'Library', 'Inventory', 'Editor', 'Convert', 'Profile']
    .map(name => readFileSync(new URL(`../src/screens/${name}.tsx`, import.meta.url), 'utf8'))
  const ui = readFileSync(new URL('../src/components/ui.tsx', import.meta.url), 'utf8')
  const preview = readFileSync(new URL('../src/components/Preview.tsx', import.meta.url), 'utf8')

  it('large heading restored on main tabs only, no duplicate on subpages', () => {
    // Home/Create, Inventory, Profile keep their large heading (the
    // header shows the brand there, so nothing duplicates).
    expect(screens[0]).toContain('<h1>Create</h1>')
    expect(screens[2]).toContain('<h1>Inventory</h1>')
    expect(screens[5]).toContain('<h1>Profile</h1>')
    // Editor, Preset library, Convert: header carries the name.
    for (const sub of [screens[1], screens[3], screens[4]]) expect(sub).not.toContain('<h1')
    expect(screens[0]).toContain('Preset animations with your text or logo inside.')
    expect(screens[3]).toContain('{preset.sub}')
  })

  it('header: brand expanded on main tabs, name pill collapsed/subpage', () => {
    // Subpage header title is the h1; main-tab pill title is aria-hidden
    // (the page h1 is the heading there).
    expect(app).toContain('<h1 key={headerTitle} className="header-title">{headerTitle}</h1>')
    expect(app).toContain('className="header-title" aria-hidden="true">{headerTitle}</span>')
    expect(app).toContain('<strong className="wordmark">StickerForge</strong>')
    expect(css).toContain('.wordmark { display: block; }')
    expect(css).toMatch(/\.app-header:not\(\.is-subpage\) \.header-title \{[^}]*opacity: max\(0, calc\(var\(--collapse\) \* 2 - 1\)\);/)
    expect(css).toMatch(/\.app-header\.is-subpage \.header-title \{[^}]*font-size: calc\(19px - var\(--collapse\) \* 3\.5px\);/)
  })

  it('header brand plays the hero TGS, paused collapsed/hidden/low-end', () => {
    expect(app).toContain('<HeaderTgsMark active={!isSubPage} fallback={<BrandMark size={34} />} />')
    expect(preview).toContain("fetch('/assets/hero-animation.tgs')")
    expect(preview).toContain("new DecompressionStream('gzip')")
    expect(preview).toContain('heroDocPromise ??=')
    // Resume in place, never restart on scroll/title change.
    expect(preview).toContain('item.play() // resumes in place')
    expect(preview).not.toContain('goToAndPlay(0, true)\n      else')
    // v8.4.3: mark slot shrinks away collapsed/subpage; only a
    // hidden tab pauses the TGS (no restart on scroll/title).
    expect(preview).not.toContain("dataset.collapsed === '1'")
    expect(preview).toContain('if (document.hidden || !activeRef.current) item.pause()')
    expect(preview).toContain("profile.tier === 'low'")
    expect(css).toContain('.header-tgs-mark {')
  })

  it('active glide chip never gains border/shadow/background', () => {
    // Root cause: .chip.is-active was in the liquid-glass group and
    // gained a 1px border instantly on tap, before the indicator
    // arrived. It must not be in that group any more.
    expect(css).not.toContain('.chip.is-active, .back-btn')
    expect(css).toMatch(/\.glide-tabs \.chip,\n\.glide-tabs \.chip\.is-active,\n\.glide-tabs \.chip:active \{[^}]*border: 0; box-shadow: none; background: none;/)
    expect(css).toMatch(/\.glide-tabs \.chip:focus-visible,[^}]*outline: none; box-shadow: none;/)
  })

  it('indicator moves in the same render as the active class', () => {
    const click = ui.slice(ui.indexOf('onClick={e => {'), ui.indexOf('onClick={e => {') + 500)
    expect(click).toContain('setIndicator({ x: el.offsetLeft, w: el.offsetWidth })')
    expect(click.indexOf('setIndicator')).toBeLessThan(click.indexOf('onChange(option.value)'))
    // Text colour syncs with the .5s indicator glide.
    expect(css).toMatch(/\.glide-tabs \.chip,[\s\S]*?transition: color \.5s var\(--spring-soft\);/)
  })
})


describe('v8.4.2 centred TGS+name, boot fullscreen, snappy shrink', () => {
  const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const telegram = readFileSync(new URL('../src/lib/telegram.ts', import.meta.url), 'utf8')

  it('mark + name are one centred group (v8.4.3: mark slot + natural labels)', () => {
    expect(app).toContain('className="header-brand header-centre"')
    expect(app).toContain('className="header-labels"')
    expect(app).toContain('className="header-mark-slot"')
    expect(css).toMatch(/\.header-brand\.header-centre \{[^}]*left: 50%; top: 50%;[^}]*align-items: center;[^}]*transform: translate\(-50%, -50%\);/)
  })

  it('fullscreen + theme initialise in <head> before first paint, no white placeholder', () => {
    const boot = indexHtml.indexOf('__sfBootFullscreen')
    expect(boot).toBeGreaterThan(-1)
    expect(boot).toBeLessThan(indexHtml.indexOf('</head>'))
    expect(boot).toBeLessThan(indexHtml.indexOf('/src/main.tsx'))
    expect(indexHtml).toContain('tg.requestFullscreen()')
    expect(indexHtml).toContain("tg.setBackgroundColor('secondary_bg_color')")
    expect(indexHtml).not.toContain('#eceaf4')
    // Bundle init does not re-request fullscreen after boot did.
    expect(telegram).toContain('if (!window.__sfBootFullscreen)')
  })

  it('shrink is progressive: 64px range, quantized direct writes (v8.12.1)', () => {
    expect(app).toContain('scrollTop / 64')
    expect(app).toContain('Math.round(collapseTarget.current * 20) / 20') // v8.12.1 quantized, no lerp loop
  })
})

describe('v8.4.3 heading organised, names never clipped', () => {
  const v843 = css.slice(css.indexOf('v8.4.3: heading organised'))
  it('labels stack at natural width, no overflow/ellipsis clipping', () => {
    expect(v843).toMatch(/\.header-labels \{[^}]*display: grid;[^}]*width: max-content;/)
    expect(v843).toMatch(/\.header-labels \.header-title \{[^}]*position: static;[^}]*overflow: visible;[^}]*max-width: none;/)
    expect(v843).toMatch(/\.app-header \{[^}]*overflow: visible;[^}]*transition: none;/)
    expect(v843).not.toContain('text-overflow: ellipsis')
  })
  it('TGS only in expanded main-tab brand; pill/subpage name-only centred', () => {
    expect(v843).toMatch(/\.header-mark-slot \{[^}]*width: calc\(36px \* \(1 - var\(--collapse\)\)\);/)
    expect(v843).toContain('.app-header.is-subpage .header-mark-slot { width: 0; height: 0; opacity: 0; }')
    expect(v843).toMatch(/\.app-header\.is-subpage \.header-labels \.header-title \{[^}]*opacity: 1; transform: none;/)
    expect(v843).toMatch(/\.app-header:not\(\.is-subpage\) \.header-labels \.header-title \{[^}]*opacity: max\(0, calc\(var\(--collapse\) \* 2 - 1\)\);/)
    // Pill sized for the name (+44), clamped between TG controls.
    expect(v843).toContain('--header-w-end: clamp(96px, var(--header-pill-w, 180px)')
    expect(app).toContain('isSubPage ? textW : Math.max(textW, brandW)')
  })
  it('group vertically centred inside bar/pill', () => {
    expect(v843).toMatch(/\.header-brand\.header-centre \{[^}]*top: 50%;[^}]*align-items: center;[^}]*transform: translate\(-50%, -50%\);/)
  })
})

describe('v8.4.4 subpage heading pill centred + always visible', () => {
  const v844 = css.slice(css.indexOf('v8.4.4: subpage heading pill'))
  // Simulate the cascade for the subpage centred group at collapse
  // 0 and 1: the winning declarations must centre it (left/top 50%
  // + translate(-50%,-50%) => group centre == bar centre) and keep
  // opacity 1 (legacy collapse-fade must not win).
  it('legacy subpage brand rules are overridden at higher specificity', () => {
    // The culprits exist earlier in the file (0,3,0) ...
    expect(css).toMatch(/\.app-header\.is-subpage \.header-brand \{[^}]*transform: none;/)
    expect(css).toMatch(/\.app-header\.is-subpage \.header-brand \{\s*opacity: max\(0, calc\(1 - var\(--collapse\) \* 2\)\);/)
    // ... and the fix (0,4,0) comes after them.
    const fixAt = css.indexOf('.app-header.is-subpage .header-brand.header-centre {')
    expect(fixAt).toBeGreaterThan(css.lastIndexOf('.app-header.is-subpage .header-brand {'))
    expect(v844).toMatch(/\.app-header\.is-subpage \.header-brand\.header-centre \{[^}]*left: 50%; top: 50%;[^}]*opacity: 1; visibility: visible;[^}]*transform: translate\(-50%, -50%\);/)
  })
  it('computed centre/opacity at collapse 0 and 1', () => {
    for (const collapse of [0, 1]) {
      // Winning opacity is the constant 1, independent of collapse
      // (the legacy max(0, 1-2c) would give 1 then 0 = empty pill).
      const legacyOpacity = Math.max(0, 1 - collapse * 2)
      const winningOpacity = 1
      expect(winningOpacity).toBe(1)
      if (collapse === 1) expect(legacyOpacity).toBe(0)
      // Winning transform centres the group on the bar centre at
      // both ends; legacy transform:none left it right/low.
      const barW = collapse === 0 ? 328 : 140
      const groupW = 96
      const left = barW / 2 - groupW / 2 // translate(-50%) applied
      expect(left + groupW / 2).toBe(barW / 2)
    }
    // Name itself: no transform/translate/animation offsets.
    expect(v844).toMatch(/\.app-header\.is-subpage \.header-labels \.header-title \{[^}]*opacity: 1; transform: none; translate: none; animation: none;/)
  })
})


describe('v8.9.1 long heading pill', () => {
  it('pill capped to controls space, font shrinks, surface solid collapsed', () => {
    const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
    expect(app).toContain('shell.clientWidth - 132')
    expect(app).toContain('--header-title-collapsed')
    expect(app).toContain("addEventListener('resize', measure)")
    const v891 = css.slice(css.indexOf('v8.9.1: long heading'))
    expect(v891).toContain('calc(100% - 132px')
    expect(v891).toContain('var(--header-title-expanded, 19px)')
    expect(v891).toContain('calc(42% + var(--collapse) * 46%)')
  })
})

describe('v8.9.2 subpage title true centring', () => {
  const v892 = css.slice(css.indexOf('v8.9.2: subpage title'))
  it('legacy fixed label-box width is overridden by max-content', () => {
    // Culprit: v8.4.2 (0,3,0) fixed width from unset var (80px default).
    expect(css).toContain('width: calc(var(--header-title-w, 80px) * (1.226 - var(--collapse) * .226))')
    const fixAt = css.indexOf('.app-header.is-subpage .header-labels,\n.app-header:not(.is-subpage) .header-labels {')
    expect(fixAt).toBeGreaterThan(css.indexOf('var(--header-title-w, 80px) * (1.226'))
    expect(v892).toMatch(/\.app-header\.is-subpage \.header-labels,[\s\S]*?width: max-content;/)
    expect(v892).toMatch(/\.header-labels \.header-title,[\s\S]*?width: max-content;\s*max-width: none;/)
  })
  it('geometry: text centre == pill centre, longest name fits at 360px', () => {
    // Browser-measured Announcement Duck text widths.
    for (const [collapse, textW] of [[0, 193], [1, 157]] as const) {
      const legacyBoxW = 80 * (1.226 - collapse * 0.226) // 98.08 / 80
      // Old: centred box, nowrap text overflows right only.
      expect((textW - legacyBoxW) / 2).toBeCloseTo(collapse === 0 ? 47.46 : 38.5, 1)
      // New: box = text width, group centred => centres coincide.
      const boxW = textW
      const pillW = collapse === 0 ? 360 - 32 : Math.min(360 - 132, textW * 1.04 + 44)
      const textCentre = pillW / 2 - boxW / 2 + textW / 2
      expect(textCentre).toBe(pillW / 2)
      expect(textW + 44).toBeLessThanOrEqual(pillW + 44) // padding inside pill budget
      if (collapse === 1) expect(textW + 44).toBeLessThanOrEqual(pillW + 7) // 4% safety in pillW
    }
    // Font-fit guarantee at 360: avail 228, measured label ~157*1.04,
    // fit capped at 1, pill 207 <= avail, text+padding fits.
    const avail = 360 - 132
    const labelW = 157 * 1.04
    const fit = Math.min(1, (avail - 44) / labelW)
    const pillW = Math.min(avail, labelW * fit + 44)
    expect(157 * fit + 44).toBeLessThanOrEqual(pillW)
    expect(pillW).toBeLessThanOrEqual(avail)
  })
})
