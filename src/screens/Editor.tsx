import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { HelpCircle, MoveHorizontal, MoveVertical, Plus, RotateCcw, RotateCw, Shapes, Type, X } from 'lucide-react'
import type { Ctx } from '../app/types'
import { useCta } from '../app/useCta'
import { PresetPreview, staticFrame } from '../components/Preview'
import { DownloadButtons, SendRow } from '../components/ResultCard'
import { Accordion, Segmented, SliderRow, Spinner, Switch, TelegramStar, UploadZone } from '../components/ui'
import { formatBytes } from '../lib/format'
import type { AnimMode, PresetDef } from '../lib/presets'
import { SLOT_FONTS, parseUploadedFont, type SlotStyle } from '../lib/slotshapes'
import type { ArtworkTarget } from '../lib/image'
import { haptic, type TelegramWebApp } from '../lib/telegram'
import { telegramUserId } from '../lib/inventory'
import { RECENT_COLOURS_KEY, readUserStorage, writeUserStorage } from '../lib/user-storage'
import { savePrefsPatch } from '../lib/prefs'
import {
  clearPaidRecord, designFingerprint, loadPaidPointer, readPaidRecord, savePaidRecord,
} from '../lib/payment-state'

const ColourPicker = lazy(() => import('../components/ColourPicker').then(m => ({ default: m.ColourPicker })))

type EditorResult = { tgs: Blob; png: Blob | null; webp: Blob | null; bytes: number; signature: string }

/* 18+ editor blur (v8.7.0): blurred presets open with the editor
   preview blurred too; the 18+ mark on the stage toggles it. State
   is per-session module state (survives leaving/re-entering the
   editor, fresh app load starts blurred), never persisted. */
const editorBlurState = new Map<string, boolean>()
export function isEditorBlurred(presetId: string): boolean {
  return editorBlurState.get(presetId) ?? true
}
export function setEditorBlurred(presetId: string, blurred: boolean): void {
  editorBlurState.set(presetId, blurred)
}

/* Preset editor. Preview and export are built by the same server
   document, so what the user sees is exactly what exports; original
   animation timing is untouched. Controls follow the preset slot
   type and fixed-fit rules — nothing generic that does nothing. */

export type EditorPlacement = { size: number; dx: number; dy: number; rotation: number }
export type EditorDesignState = {
  text: string
  secondaryText: string
  logoSvg: string
  fontId: string
  hasCustomFont: boolean
  colour: string
  /** Mono logo colour when it differs from the word colour
      (Peach Waistband slap logo); defaults to the word colour. */
  logoColour: string
  accent: string
  gradient: boolean
  gradientTo: string
  outline: boolean
  outlineWidth: number
  outlineColour: string
  placements: Record<'text' | 'logo', EditorPlacement>
  mode: AnimMode
  gentleMotion: boolean
  shirtContent: 'keep' | 'logo' | 'text'
  shirtText: string
  shirtLogoSvg: string
  shirtColour: string
  shirtPlacement: EditorPlacement
}

const normWords = (value: string) =>
  value.split('\n').map(line => line.trim()).filter(Boolean).join('\n')
const sameColour = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
const placementChanged = (p: EditorPlacement) =>
  p.size !== 100 || p.dx !== 0 || p.dy !== 0 || p.rotation !== 0
/* Words count as set only when they would actually replace the
   artwork: clearing a non-empty default (Cube "FORGE") falls back
   to that same default server-side, and empty words on an
   empty-default preset keep the exact original — neither is a
   customisation on its own. */
const wordsSet = (value: string, defaultValue: string) =>
  normWords(value) !== '' && normWords(value) !== normWords(defaultValue)

/** Which slot contents are part of the design. For slotType 'both'
    the Words/Logo segmented control is only the editing focus:
    words and logo are independent, switching focus never resets
    the other, and both are included when both are set (Operator
    Duck: step-1/step-2 words plus the logo step). Untouched
    default words do NOT ride along with an uploaded logo — the
    user must actually set words (or tune their font/placement)
    for both to be included; clearing the words or removing the
    logo is how either side is dropped again. */
export function presetContentInclusion(
  preset: PresetDef, design: EditorDesignState,
): { includeText: boolean; includeLogo: boolean; both: boolean } {
  const includeLogo = preset.slotType !== 'text' && design.logoSvg.trim() !== ''
  let includeText: boolean
  if (preset.slotType === 'logo') {
    includeText = false
  } else if (!includeLogo) {
    includeText = true
  } else {
    const fontTuned = design.hasCustomFont
      || design.fontId !== (preset.defaultFontId ?? 'baloo-2')
    includeText = wordsSet(design.text, preset.defaultText)
      || wordsSet(design.secondaryText, preset.secondary?.defaultText ?? '')
      || ((normWords(design.text) !== '' || normWords(design.secondaryText) !== '')
        && (fontTuned || placementChanged(design.placements.text)))
  }
  return { includeText, includeLogo, both: includeText && includeLogo }
}

/** True once the user has customised something meaningful versus
    the preset defaults. The Buy/Create CTA stays disabled until
    then (paid and free alike) so nobody pays for — or creates —
    the untouched default/original. Merely switching the
    Words/Logo editing focus, opening a section, or changing the
    output target does not count; animation mode does. */
export function isPresetCustomised(preset: PresetDef, design: EditorDesignState): boolean {
  // Locked-style year slot: only a changed year (or tummy text)
  // counts. Font/colour/placement customise the tummy text
  // only, so tweaking them with no tummy text (and the default
  // year) changes nothing and must never pop Buy/Create for
  // the untouched original.
  if (preset.lockedStyle) return wordsSet(design.text, preset.defaultText)
    || wordsSet(design.secondaryText, preset.secondary?.defaultText ?? '')
  if (preset.slotType !== 'logo' && wordsSet(design.text, preset.defaultText)) return true
  if (preset.secondary
    && wordsSet(design.secondaryText, preset.secondary.defaultText)) return true
  if (preset.slotType !== 'text' && design.logoSvg.trim() !== '') return true
  // Style-only tweaks count ONLY when they restyle real content:
  // non-empty default lettering, or words/logo already set above.
  // Colour/font/placement on an empty slot builds the exact
  // original — counting it let users pay for the untouched
  // default (pre-public audit). Accent recolours artwork itself
  // where shown, so it always counts there.
  const hasDefaultContent = normWords(preset.defaultText) !== ''
    || normWords(preset.secondary?.defaultText ?? '') !== ''
  if (hasDefaultContent) {
    if (preset.slotType !== 'logo'
      && (design.hasCustomFont || design.fontId !== (preset.defaultFontId ?? 'baloo-2'))) return true
    if (!sameColour(design.colour, preset.defaultColour)) return true
    if (design.gradient || design.outline) return true
    if (placementChanged(design.placements.text)) return true
  }
  if (!preset.hideAccent && !sameColour(design.accent, preset.defaultAccent)) return true
  if (design.mode !== 'normal' || design.gentleMotion) return true
  if (preset.shirt && design.shirtContent === 'text' && design.shirtText.trim() !== '') return true
  if (preset.shirt && design.shirtContent === 'logo' && design.shirtLogoSvg.trim() !== '') return true
  return false
}

/** Native destructive confirm: Telegram popup with a destructive
    button first, then showConfirm, then the browser confirm
    outside Telegram (dev). Cancelling does nothing. */
export function confirmDestructive(
  tg: TelegramWebApp | undefined,
  opts: { title: string; message: string; confirmText: string },
  onConfirm: () => void,
): void {
  try {
    if (tg?.showPopup) {
      tg.showPopup({
        title: opts.title,
        message: opts.message,
        buttons: [
          { id: 'cancel', type: 'cancel', text: 'Cancel' },
          { id: 'confirm', type: 'destructive', text: opts.confirmText },
        ],
      }, id => { if (id === 'confirm') onConfirm() })
      return
    }
    if (tg?.showConfirm) {
      tg.showConfirm(opts.message, confirmed => { if (confirmed) onConfirm() })
      return
    }
  } catch { /* fall through to the browser confirm */ }
  if (window.confirm(opts.message)) onConfirm()
}

export function EditorScreen({ ctx, preset }: { ctx: Ctx; preset: PresetDef }) {
  // Paid-creation restore (v8.14.4): minimising can reload the
  // WebView, losing the in-memory unlock + design. A persisted
  // pending/paid order restores the exact design here; the server
  // re-issues the unlock only for a verified paid order.
  const tgUserId = telegramUserId(ctx.tg) ?? undefined
  const [restoredPaid] = useState(() => readPaidRecord(preset.id, tgUserId))
  const restoredDesign = (restoredPaid?.design ?? {}) as Record<string, any>
  const restoredStyle = (restoredDesign.style ?? {}) as Record<string, any>
  const restoredContent: 'text' | 'logo' = restoredDesign.content === 'logo' ? 'logo' : 'text'
  const [text, setText] = useState(typeof restoredDesign.text === 'string' ? restoredDesign.text : preset.defaultText)
  const [secondaryText, setSecondaryText] = useState(
    typeof restoredDesign.secondaryText === 'string' ? restoredDesign.secondaryText : preset.secondary?.defaultText ?? '')
  const [openSection, setOpenSection] = useState<string | null>(null)
  const [content, setContent] = useState<'text' | 'logo'>(
    restoredPaid ? restoredContent : preset.defaultContent ?? (preset.slotType === 'logo' ? 'logo' : 'text'))
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [logoSvg, setLogoSvg] = useState(typeof restoredDesign.logoSvg === 'string' ? restoredDesign.logoSvg : '')
  const [fontId, setFontId] = useState(typeof restoredDesign.fontId === 'string' ? restoredDesign.fontId : preset.defaultFontId ?? 'baloo-2')
  const [customFont, setCustomFont] = useState<{ name: string; base64: string } | null>(
    typeof restoredDesign.uploadedFontBase64 === 'string' && restoredDesign.uploadedFontBase64
      ? { name: 'Restored font', base64: restoredDesign.uploadedFontBase64 } : null)
  const [colour, setColour] = useState(typeof restoredStyle.colour === 'string' ? restoredStyle.colour : preset.defaultColour)
  const [logoColour, setLogoColour] = useState(
    typeof restoredDesign.logoStyle?.colour === 'string' ? restoredDesign.logoStyle.colour
      : preset.logoDefaultColour ?? preset.defaultColour)
  const [accent, setAccent] = useState(typeof restoredDesign.accent === 'string' ? restoredDesign.accent : preset.defaultAccent)
  const [gradient, setGradient] = useState(Boolean(restoredStyle.gradient))
  const [gradientTo, setGradientTo] = useState(typeof restoredStyle.gradientTo === 'string' ? restoredStyle.gradientTo : '#38bdf8')
  const [outline, setOutline] = useState(Boolean(restoredStyle.outline))
  const [outlineWidth, setOutlineWidth] = useState(typeof restoredStyle.outlineWidth === 'number' ? restoredStyle.outlineWidth : 6)
  const [outlineColour, setOutlineColour] = useState(typeof restoredStyle.outlineColour === 'string' ? restoredStyle.outlineColour : '#16202b')
  // Placement is per content mode: a logo's size/offset/tilt never
  // carries into the text placement (and vice versa) when switching.
  // Both placements are part of the design when both contents are
  // set, so a restored paid design reads textStyle/logoStyle when
  // present and falls back to the legacy single `style`.
  type Placement = EditorPlacement
  const defaultPlacement: Placement = { size: 100, dx: 0, dy: 0, rotation: 0 }
  const placementFrom = (src: Record<string, any> | undefined): Placement => ({
    size: typeof src?.size === 'number' ? src.size : 100,
    dx: typeof src?.dx === 'number' ? src.dx : 0,
    dy: typeof src?.dy === 'number' ? src.dy : 0,
    rotation: typeof src?.rotation === 'number' ? src.rotation : 0,
  })
  const [placements, setPlacements] = useState<Record<'text' | 'logo', Placement>>({
    text: restoredPaid
      ? placementFrom(restoredDesign.textStyle
        ?? (restoredContent === 'text' ? restoredStyle : undefined))
      : { ...defaultPlacement },
    logo: restoredPaid
      ? placementFrom(restoredDesign.logoStyle
        ?? (restoredContent === 'logo' ? restoredStyle : undefined))
      : { ...defaultPlacement },
  })
  const { size, dx, dy, rotation } = placements[content]
  const setPlacement = (patch: Partial<Placement>) =>
    setPlacements(prev => ({ ...prev, [content]: { ...prev[content], ...patch } }))
  const setSize = (v: number) => setPlacement({ size: v })
  const setDx = (v: number) => setPlacement({ dx: v })
  const setDy = (v: number) => setPlacement({ dy: v })
  const setRotation = (v: number) => setPlacement({ rotation: v })
  const [editorBlurred, setEditorBlurredState] = useState(() => isEditorBlurred(preset.id))
  const toggleEditorBlur = () => {
    const next = !editorBlurred
    setEditorBlurred(preset.id, next)
    setEditorBlurredState(next)
  }
  // Shirt branding (Developer Saying): keep the original print, or
  // replace it with a logo / short name, placed independently.
  const [shirtContent, setShirtContent] = useState<'keep' | 'logo' | 'text'>(
    ['keep', 'logo', 'text'].includes(restoredDesign.shirtContent) ? restoredDesign.shirtContent : 'keep')
  const [shirtText, setShirtText] = useState(typeof restoredDesign.shirtText === 'string' ? restoredDesign.shirtText : '')
  const [shirtLogoFile, setShirtLogoFile] = useState<File | null>(null)
  const [shirtLogoSvg, setShirtLogoSvg] = useState(typeof restoredDesign.shirtLogoSvg === 'string' ? restoredDesign.shirtLogoSvg : '')
  const [shirtLogoBusy, setShirtLogoBusy] = useState(false)
  const [shirtColour, setShirtColour] = useState(
    typeof restoredDesign.shirtStyle?.colour === 'string' ? restoredDesign.shirtStyle.colour : preset.shirt?.defaultColour ?? '#ff57bb')
  const [shirtPlacement, setShirtPlacement] = useState<Placement>({
    size: typeof restoredDesign.shirtStyle?.size === 'number' ? restoredDesign.shirtStyle.size : 100,
    dx: typeof restoredDesign.shirtStyle?.dx === 'number' ? restoredDesign.shirtStyle.dx : 0,
    dy: typeof restoredDesign.shirtStyle?.dy === 'number' ? restoredDesign.shirtStyle.dy : 0,
    rotation: typeof restoredDesign.shirtStyle?.rotation === 'number' ? restoredDesign.shirtStyle.rotation : 0,
  })
  const [mode, setMode] = useState<AnimMode>(typeof restoredDesign.mode === 'string' ? restoredDesign.mode as AnimMode : 'normal')
  const [gentleMotion, setGentleMotion] = useState(Boolean(restoredDesign.gentleMotion))
  const [previewState, setPreviewState] = useState<'loading' | 'updating' | 'ready'>('loading')
  const [logoBusy, setLogoBusy] = useState(false)
  const [target, setTarget] = useState<ArtworkTarget>('sticker')
  const [picker, setPicker] = useState<'colour' | 'logoColour' | 'accent' | 'gradientTo' | 'outlineColour' | null>(null)
  const [doc, setDoc] = useState<Record<string, unknown> | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<EditorResult | null>(null)
  const [paying, setPaying] = useState(false)
  const [paidInfoOpen, setPaidInfoOpen] = useState(false)
  const [unlock, setUnlock] = useState<{ signature: string; token: string; orderId?: string } | null>(null)
  const fontInput = useRef<HTMLInputElement>(null)
  const recent = useMemo<string[]>(() => {
    try { return JSON.parse(readUserStorage(window.localStorage, RECENT_COLOURS_KEY, tgUserId) || '[]') as string[] } catch { return [] }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picker])

  const designState: EditorDesignState = {
    text, secondaryText, logoSvg, fontId, hasCustomFont: Boolean(customFont),
    colour, logoColour, accent, gradient, gradientTo, outline, outlineWidth, outlineColour,
    placements, mode, gentleMotion,
    shirtContent, shirtText, shirtLogoSvg, shirtColour, shirtPlacement,
  }
  const { includeLogo, both: bothIncluded } =
    presetContentInclusion(preset, designState)
  const customised = isPresetCustomised(preset, designState)
  /* Anything at all to clear/reset — broader than `customised`:
     clearing the default word, a gradient colour chosen while
     the effect is off, or a shirt colour behind "Keep" are not
     customisations, but Reset should still undo them. The
     Words/Logo editing focus and output target alone do not
     count, so Reset never pops in for a mere focus switch. */
  const hasEdits = Boolean(result)
    || text !== preset.defaultText
    || secondaryText !== (preset.secondary?.defaultText ?? '')
    || logoSvg.trim() !== '' || Boolean(logoFile)
    || shirtLogoSvg.trim() !== '' || Boolean(shirtLogoFile)
    || fontId !== (preset.defaultFontId ?? 'baloo-2') || Boolean(customFont)
    || !sameColour(colour, preset.defaultColour)
    || !sameColour(logoColour, preset.logoDefaultColour ?? preset.defaultColour)
    || !sameColour(accent, preset.defaultAccent)
    || gradient || gradientTo.toLowerCase() !== '#38bdf8'
    || outline || outlineWidth !== 6 || outlineColour.toLowerCase() !== '#16202b'
    || placementChanged(placements.text) || placementChanged(placements.logo)
    || mode !== 'normal' || gentleMotion
    || shirtContent !== 'keep' || shirtText !== ''
    || !sameColour(shirtColour, preset.shirt?.defaultColour ?? '#ff57bb')
    || placementChanged(shirtPlacement)
  const clearText = () => confirmDestructive(ctx.tg, {
    title: 'Clear text?',
    message: 'Your words will be removed from this sticker.',
    confirmText: 'Clear',
  }, () => {
    setText(''); setResult(null); haptic(ctx.tg, 'warning')
  })
  const clearSecondaryText = () => confirmDestructive(ctx.tg, {
    title: `Clear ${preset.secondary?.label ?? 'text'}?`,
    message: 'This text will be removed from the sticker.',
    confirmText: 'Clear',
  }, () => {
    setSecondaryText(''); setResult(null); haptic(ctx.tg, 'warning')
  })
  /* Whole-sticker reset: every editable field back to the preset
     defaults and the made result dropped. Deliberately NOT
     touched: Inventory, the 18+ blur choice, and any paid
     unlock/record — a paid design re-entered exactly still
     unlocks, resetting never destroys a payment. */
  const resetSticker = () => {
    if (busy || paying || logoBusy || shirtLogoBusy) return
    confirmDestructive(ctx.tg, {
      title: 'Reset sticker?',
      message: 'Text, logo, colours, font and placement will go back to the preset defaults. Your Inventory will not be changed.',
      confirmText: 'Reset',
    }, () => {
      setText(preset.defaultText)
      setSecondaryText(preset.secondary?.defaultText ?? '')
      setContent(preset.defaultContent ?? (preset.slotType === 'logo' ? 'logo' : 'text'))
      setLogoFile(null); setLogoSvg('')
      setFontId(preset.defaultFontId ?? 'baloo-2'); setCustomFont(null)
      setColour(preset.defaultColour)
      setLogoColour(preset.logoDefaultColour ?? preset.defaultColour)
      setAccent(preset.defaultAccent)
      setGradient(false); setGradientTo('#38bdf8')
      setOutline(false); setOutlineWidth(6); setOutlineColour('#16202b')
      setPlacements({ text: { ...defaultPlacement }, logo: { ...defaultPlacement } })
      setShirtContent('keep'); setShirtText('')
      setShirtLogoFile(null); setShirtLogoSvg('')
      setShirtColour(preset.shirt?.defaultColour ?? '#ff57bb')
      setShirtPlacement({ ...defaultPlacement })
      setMode('normal'); setGentleMotion(false)
      setTarget('sticker'); setPicker(null)
      setOpenSection(null); setPaidInfoOpen(false); setResult(null)
      haptic(ctx.tg, 'warning')
      ctx.setNotice('Sticker reset to preset defaults.')
    })
  }
  const styleFor = (placement: Placement, partColour: string): SlotStyle => ({
    colour: partColour, gradient, gradientTo, outline, outlineWidth, outlineColour,
    size: placement.size, dx: placement.dx, dy: placement.dy, rotation: placement.rotation,
  })
  const textStyle = styleFor(placements.text, colour)
  const logoStyle = styleFor(placements.logo, preset.logoDefaultColour ? logoColour : colour)
  // Legacy single-content `style`: the included content's style.
  // Deliberately independent of the Words/Logo editing focus, so
  // switching focus changes neither the preview params nor a paid
  // design's signature.
  const style: SlotStyle = includeLogo && !bothIncluded ? logoStyle : textStyle

  const presetParams = useCallback((action: 'preview' | 'export' | 'pay-create', unlockToken?: string) => ({
    ...(unlockToken ? { unlockToken } : {}),
    action, presetId: preset.id, text, secondaryText,
    // 'both' = words AND logo are in the design (see
    // presetContentInclusion); single-content designs keep the
    // exact legacy params shape so in-flight paid signatures and
    // the server creation hash do not change under the user.
    content: bothIncluded ? 'both' : includeLogo ? 'logo' : 'text',
    logoSvg: preset.slotType !== 'text' && logoSvg ? logoSvg : undefined,
    fontId, uploadedFontBase64: customFont?.base64,
    accent, mode, gentleMotion, style,
    ...(bothIncluded
      ? { includeText: true, includeLogo: true, textStyle, logoStyle }
      : {}),
    shirtContent, shirtText,
    shirtLogoSvg: shirtContent === 'logo' ? shirtLogoSvg : undefined,
    shirtStyle: { colour: shirtColour, ...shirtPlacement },
  }), [preset.id, text, secondaryText, preset.slotType, bothIncluded, includeLogo, logoSvg, fontId, customFont, accent, mode, gentleMotion,
    shirtContent, shirtText, shirtLogoSvg, shirtColour, shirtPlacement,
    colour, logoColour, gradient, gradientTo, outline, outlineWidth, outlineColour, placements]) // eslint-disable-line react-hooks/exhaustive-deps

  const locked = Boolean(preset.paid) && !(ctx.isAdmin && ctx.ownerFreeCreation)
  const priceStars = preset.priceStars ?? 50
  const creationSignature = JSON.stringify(presetParams('export'))
  const unlockToken = unlock && unlock.signature === creationSignature ? unlock.token : undefined
  const creationUnlocked = !locked || Boolean(unlockToken)

  // Re-check a persisted order against the server (mount, focus,
  // Telegram `activated` after minimise). Only a verified paid,
  // unconsumed order returns a token; consumed/refunded clears the
  // stored record so the user is not stuck on a dead unlock.
  const paidCheckInFlight = useRef(false)
  const checkPaidOrder = useCallback(async (
    orderId: string, signature: string, announce: boolean,
  ): Promise<'paid' | 'pending' | 'dead' | 'error'> => {
    if (paidCheckInFlight.current) return 'pending'
    paidCheckInFlight.current = true
    try {
      const check = await fetch('/api/preset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...ctx.authHeaders() },
        body: JSON.stringify({ action: 'pay-status', presetId: preset.id, orderId }),
      })
      const state = await check.json().catch(() => ({})) as {
        status?: string; unlockToken?: string; consumed?: boolean
      }
      if (state.status === 'paid' && state.unlockToken && !state.consumed) {
        setUnlock({ signature, token: state.unlockToken, orderId })
        if (announce) {
          ctx.setNotice(`Payment restored — ${preset.name} is unlocked for this design. Tap Create TGS sticker to make it.`)
        }
        return 'paid'
      }
      if (state.consumed || state.status === 'refunded') {
        clearPaidRecord(ctx.tg, preset.id, tgUserId)
        return 'dead'
      }
      return state.status === 'pending' ? 'pending' : 'error'
    } catch {
      return 'error'
    } finally {
      paidCheckInFlight.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset.id, preset.name])

  useEffect(() => {
    if (!locked || unlockToken) return
    const restore = () => {
      const record = readPaidRecord(preset.id, tgUserId)
      if (record && record.signature === creationSignature) {
        void checkPaidOrder(record.orderId, record.signature, true)
        return
      }
      // No local design (other device / cleared storage): the
      // CloudStorage pointer unlocks only an exact-design match.
      void loadPaidPointer(ctx.tg).then(pointer => {
        if (pointer && pointer.presetId === preset.id
          && pointer.fingerprint === designFingerprint(creationSignature)) {
          void checkPaidOrder(pointer.orderId, creationSignature, true)
        }
      })
    }
    restore()
    const onVisible = () => { if (document.visibilityState === 'visible') restore() }
    window.addEventListener('focus', restore)
    document.addEventListener('visibilitychange', onVisible)
    ctx.tg?.onEvent?.('activated', restore)
    return () => {
      window.removeEventListener('focus', restore)
      document.removeEventListener('visibilitychange', onVisible)
      ctx.tg?.offEvent?.('activated', restore)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locked, unlockToken, creationSignature, preset.id, checkPaidOrder])

  // Narrow deps (v8.2.1): buildDoc only needs authHeaders (stable in
  // App), not the whole ctx object — depending on ctx rebuilt the
  // preview (server fetch + player restart) on any App re-render,
  // e.g. a notice toast or CTA busy/label change.
  const { authHeaders, setNotice } = ctx
  const buildDoc = useCallback(async (): Promise<Record<string, unknown>> => {
    const response = await fetch('/api/preset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(presetParams('preview')),
    })
    const data = await response.json().catch(() => ({})) as { doc?: Record<string, unknown>; error?: string }
    if (!response.ok || !data.doc) throw new Error(data.error || 'Preview could not be built.')
    return data.doc
  }, [presetParams, authHeaders])

  useEffect(() => {
    // Display-font CSS is render-blocking weight on home; load it only
    // when an editor (font chips) actually opens.
    if (document.querySelector('link[data-sf-fonts]')) return
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.dataset.sfFonts = '1'
    link.href = 'https://fonts.googleapis.com/css2?family=Anton&family=Roboto:wght@500;700;900&family=Open+Sans:wght@600;800&family=Montserrat:wght@600;800&family=Poppins:wght@600;800&family=Lobster&family=Luckiest+Guy&family=Baloo+2:wght@600;800&family=Big+Shoulders+Display:wght@700;900&family=Caveat:wght@700&family=Comic+Neue:wght@700&family=Fredoka:wght@500;700&family=JetBrains+Mono:wght@700;800&family=Pacifico&family=Playfair+Display:wght@700;900&family=Rubik+Mono+One&family=Russo+One&family=Saira+Stencil+One&family=Space+Grotesk:wght@500;700&display=swap'
    document.head.appendChild(link)
  }, [])
  // A made result belongs to one exact design (+ output target).
  // Customising again removes the old "TGS ready" send/download
  // section immediately instead of leaving a stale (locked) one.
  const resultSignature = `${creationSignature}|${target}`
  useEffect(() => {
    if (result && result.signature !== resultSignature) setResult(null)
  }, [result, resultSignature])
  const previewVersion = useRef(0)
  const lastPreviewSignature = useRef('')
  useEffect(() => {
    // Dedupe (v8.14.2): identical preview params never rebuild —
    // catalog polls / notice toasts / CTA changes must not restart
    // the TGS player. Only a real design change rebuilds.
    const signature = `${locked}|${unlockToken ?? ''}|${JSON.stringify(presetParams('preview'))}`
    if (signature === lastPreviewSignature.current) return
    lastPreviewSignature.current = signature
    const version = ++previewVersion.current
    setPreviewState(prev => (prev === 'ready' ? 'updating' : 'loading'))
    const timer = window.setTimeout(() => {
      buildDoc()
        .then(next => {
          if (previewVersion.current !== version) return
          setDoc(next); setPreviewState('ready')
        })
        .catch(error => {
          if (previewVersion.current !== version) return
          lastPreviewSignature.current = '' // allow a retry of the same design
          setPreviewState('ready')
          setNotice(error instanceof Error ? error.message : 'Preview could not be built.')
        })
    }, 240)
    return () => window.clearTimeout(timer)
  }, [buildDoc, presetParams, locked, unlockToken, setNotice])

  const pickLogo = async (file: File, target: 'main' | 'shirt' = 'main') => {
    const setFile = target === 'shirt' ? setShirtLogoFile : setLogoFile
    const setSvg = target === 'shirt' ? setShirtLogoSvg : setLogoSvg
    const setBusyState = target === 'shirt' ? setShirtLogoBusy : setLogoBusy
    setFile(file); setResult(null); setSvg(''); setBusyState(true)
    try {
      if (/svg|xml/.test(file.type) || /\.(svg|xml)$/i.test(file.name)) {
        const { shrinkSvgText } = await import('../lib/image')
        const shrunk = shrinkSvgText(await file.text())
        if (shrunk.length <= 2_500_000) {
          setSvg(shrunk)
        } else {
          // Very detailed SVG: rasterize + trace it down instead of
          // rejecting the user's logo for its file size.
          ctx.setNotice('Simplifying your logo…')
          const made = await ctx.convert(file, { motion: 'still', target: 'sticker', quality: 'auto' })
          if (!made.svg) throw new Error('That logo could not be read.')
          setSvg(made.svg)
          ctx.setNotice('Logo simplified — it is now inside the preset.')
        }
      } else {
        ctx.setNotice('Tracing your logo…')
        const made = await ctx.convert(file, { motion: 'still', target: 'sticker', quality: 'auto' })
        if (!made.svg) throw new Error('That logo could not be traced.')
        setSvg(made.svg)
        ctx.setNotice('Logo traced — it is now inside the preset.')
      }
    } catch (error) {
      ctx.setNotice(error instanceof Error ? error.message : 'That logo could not be used.')
    } finally { setBusyState(false) }
  }

  const pickFont = async (file: File) => {
    try {
      const parsed = await parseUploadedFont(file)
      setCustomFont(parsed)
      ctx.setNotice(`Font “${parsed.name}” loaded and applied.`)
      haptic(ctx.tg, 'success')
    } catch {
      ctx.setNotice('That font file could not be read. Use a .ttf, .otf or .woff font.')
    }
  }

  const stillFrame = async (built: Record<string, unknown>, px: number, type: 'image/png' | 'image/webp'): Promise<Blob | null> => {
    try {
      const host = document.createElement('div')
      host.style.cssText = `position:fixed;left:-9999px;top:0;width:${px}px;height:${px}px;background:transparent`
      document.body.appendChild(host)
      const lottie = (await import('lottie-web')).default
      const item = lottie.loadAnimation({
        container: host, renderer: 'canvas', loop: false, autoplay: false,
        animationData: JSON.parse(JSON.stringify(built)) as Record<string, unknown>,
        rendererSettings: { clearCanvas: true, preserveAspectRatio: 'xMidYMid meet' },
      })
      await new Promise<void>(resolve => {
        item.addEventListener('DOMLoaded', () => resolve())
        window.setTimeout(resolve, 1200)
      })
      item.goToAndStop(staticFrame(item.totalFrames, preset.id), true)
      const canvas = host.querySelector('canvas')
      const blob = canvas
        ? await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, 0.92))
        : null
      item.destroy(); host.remove()
      return blob
    } catch { return null }
  }

  const make = async (token = unlockToken) => {
    // Untouched default: CTA is disabled, and this guard keeps any
    // other path from creating it. A verified paid unlock for the
    // exact design (paid before this gate existed) still creates.
    if (!customised && !token) return
    if (locked && !token) {
      ctx.setNotice(`Pay ${priceStars} Stars for this creation first — preview stays free.`)
      return
    }
    setBusy(true); setResult(null)
    try {
      const response = await fetch('/api/preset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...ctx.authHeaders() },
        body: JSON.stringify(presetParams('export', token)),
      })
      const data = await response.json().catch(() => ({})) as { doc?: Record<string, unknown>; tgsBase64?: string; error?: string }
      if (!response.ok || !data.doc || !data.tgsBase64) throw new Error(data.error || 'Could not make it.')
      const built = data.doc
      const tgs = new Blob([Uint8Array.from(atob(data.tgsBase64), c => c.charCodeAt(0))], { type: 'application/x-tgsticker' })
      const px = target === 'emoji' ? 100 : 512
      const [png, webp] = await Promise.all([
        stillFrame(built, px, 'image/png'),
        stillFrame(built, px, 'image/webp'),
      ])
      setResult({ tgs, png, webp, bytes: tgs.size, signature: resultSignature })
      const { action: _action, unlockToken: _token, ...recipeParams } = presetParams('export')
      await ctx.saveCreation(`${preset.name}: ${bothIncluded
        ? `${text.trim() || secondaryText.trim() || 'words'} + ${logoFile?.name || 'logo'}`
        : includeLogo ? (logoFile?.name || 'logo') : text}`,
        target === 'emoji' ? 'Preset emoji' : 'Preset sticker', tgs, `${preset.id}.tgs`, png,
        { presetId: preset.id, params: recipeParams as Record<string, unknown>, target, orderId: unlock?.orderId })
      // Creation made + in Inventory: the paid record has done
      // its job, so a later visit starts a fresh design/payment.
      clearPaidRecord(ctx.tg, preset.id, tgUserId)
      haptic(ctx.tg, 'success')
    } catch (error) {
      ctx.setNotice(error instanceof Error ? error.message : 'Could not make it.')
    } finally { setBusy(false) }
  }

  const payToUnlock = async () => {
    if (paying || busy) return
    if (!customised && !unlockToken) return
    if (!ctx.tg?.openInvoice) {
      ctx.setNotice('Open StickerForge inside Telegram to pay with Stars.')
      return
    }
    setPaying(true)
    try {
      // Never double-charge the same design: a persisted order for
      // this exact signature is checked first (e.g. paid, then the
      // app was minimised before the unlock landed).
      const existing = readPaidRecord(preset.id, tgUserId)
      if (existing && existing.signature === creationSignature) {
        const state = await checkPaidOrder(existing.orderId, existing.signature, true)
        if (state === 'paid') return
        if (state === 'pending' && Date.now() - existing.savedAt < 2 * 60 * 1000) {
          ctx.setNotice('Payment is still confirming. Wait a moment — do not pay twice for the same design.')
          return
        }
      }
      const response = await fetch('/api/preset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...ctx.authHeaders() },
        body: JSON.stringify(presetParams('pay-create')),
      })
      const data = await response.json().catch(() => ({})) as {
        orderId?: string; invoiceLink?: string; error?: string
      }
      if (!response.ok || !data.orderId || !data.invoiceLink) {
        throw new Error(data.error || 'Payment could not be started.')
      }
      // Persist BEFORE the invoice opens: minimising mid-payment
      // must restore this order + design, not ask to pay again.
      savePaidRecord(ctx.tg, {
        v: 1, presetId: preset.id, orderId: data.orderId, userId: tgUserId,
        signature: creationSignature,
        design: presetParams('export') as unknown as Record<string, unknown>,
        savedAt: Date.now(),
      })
      const status = await new Promise<string>(resolve => {
        ctx.tg!.openInvoice!(data.invoiceLink!, resolve)
      })
      if (status !== 'paid') {
        ctx.setNotice(status === 'cancelled'
          ? 'Payment cancelled — your design is still here.'
          : 'Payment was not completed. Nothing was charged for this creation.')
        return
      }
      // openInvoice is only a client hint: poll the server until the
      // bot webhook records successful_payment and issues the token.
      for (let attempt = 0; attempt < 20; attempt++) {
        const check = await fetch('/api/preset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...ctx.authHeaders() },
          body: JSON.stringify({ action: 'pay-status', presetId: preset.id, orderId: data.orderId }),
        })
        const state = await check.json().catch(() => ({})) as { status?: string; unlockToken?: string }
        if (state.status === 'paid' && state.unlockToken) {
          // Payment only unlocks — nothing is created in the
          // background and nothing enters Inventory here. The user
          // taps Create themselves when ready.
          savePaidRecord(ctx.tg, {
            v: 1, presetId: preset.id, orderId: data.orderId, userId: tgUserId,
            signature: creationSignature,
            design: presetParams('export') as unknown as Record<string, unknown>,
            savedAt: Date.now(),
          })
          setUnlock({ signature: creationSignature, token: state.unlockToken, orderId: data.orderId })
          setPaidInfoOpen(false)
          haptic(ctx.tg, 'success')
          ctx.setNotice(`Payment successful — ${preset.name} is unlocked for this design. Tap Create TGS sticker to make it.`)
          return
        }
        await new Promise(resolve => window.setTimeout(resolve, 750))
      }
      ctx.setNotice('Payment is still confirming. Wait a moment, then tap the pay button again to check — do not pay twice for the same design.')
    } catch (error) {
      ctx.setNotice(error instanceof Error ? error.message : 'Payment failed.')
    } finally { setPaying(false) }
  }

  const colourRow = (label: string, value: string, key: typeof picker) => (
    <button className="colour-trigger" onClick={() => setPicker(key)} aria-haspopup="dialog">
      <span className="colour-dot" style={{ background: value }} />
      <span className="row-text"><strong>{label}</strong><small>{value}</small></span>
    </button>
  )
  const pickerValue = picker === 'colour' ? colour
    : picker === 'logoColour' ? logoColour
    : picker === 'accent' ? accent
    : picker === 'gradientTo' ? gradientTo : outlineColour
  const pickerSet = (value: string) => {
    if (picker === 'colour') setColour(value)
    else if (picker === 'logoColour') setLogoColour(value)
    else if (picker === 'accent') setAccent(value)
    else if (picker === 'gradientTo') setGradientTo(value)
    else if (picker === 'outlineColour') setOutlineColour(value)
  }

  const fixed = Boolean(preset.fixedFit)
  // Offset range scales with the slot so small slots (flex button)
  // can't be pushed clean off their artwork.
  const offsetRange = preset.lockedStyle ? 40
    : Math.round(Math.min(90, Math.max(30, preset.slot.w * 0.35)))
  /* Multiline words (v8.8.0): a stack of line inputs with an
     "+ Add line" pill — no row-count picker to decode. Each line
     is one row on the artwork; words auto-fit, so adding a line
     just makes the stack taller and the type a touch smaller.
     Enter adds/focuses the next line, Backspace on an empty line
     removes it, pasting multi-line text spreads across the stack.
     Per-preset line/character caps are enforced gently (extra
     lines simply don't get added). */
  const maxLines = preset.multiline ? (preset.maxLines ?? 4) : 1
  const maxPerLine = preset.maxCharsPerLine ?? 30
  const textLines = text.split('\n')
  const lineInputs = useRef<Array<HTMLInputElement | null>>([])
  const focusLine = (index: number) => {
    window.setTimeout(() => lineInputs.current[index]?.focus(), 30)
  }
  const setTextLines = (next: string[]) =>
    setText(next.slice(0, maxLines).map(l => l.slice(0, maxPerLine)).join('\n'))
  const addLine = (after = textLines.length - 1) => {
    if (textLines.length >= maxLines) return
    const next = [...textLines]
    next.splice(after + 1, 0, '')
    setTextLines(next)
    focusLine(after + 1)
  }
  const removeLine = (index: number) => {
    const next = textLines.filter((_, i) => i !== index)
    setTextLines(next.length ? next : [''])
    focusLine(Math.max(0, index - 1))
  }
  const cleanText = (value: string) =>
    value.replace(/\r\n?/g, ' ').replace(/\n/g, ' ').slice(0, maxPerLine)
  const swatchRow = (label: string, swatches: string[] | undefined, value: string,
    apply: (v: string) => void, pickerKey: typeof picker) => swatches ? (
    <div className="swatch-block">
      <p className="field-label">{label}</p>
      <div className="swatch-row">
        {swatches.map(c => (
          <button key={c} className={`swatch${value.toLowerCase() === c ? ' is-active' : ''}`}
            style={{ background: c }} aria-label={`${label} ${c}`} aria-pressed={value.toLowerCase() === c}
            onClick={() => apply(c)}></button>
        ))}
        <button className="swatch swatch-custom" aria-label={`Custom ${label.toLowerCase()}`}
          onClick={() => setPicker(pickerKey)}><Plus size={15} /></button>
      </div>
    </div>
  ) : null
  const previewBusy = previewState !== 'ready' || logoBusy || shirtLogoBusy
  const fontName = customFont?.name ?? SLOT_FONTS.find(f => f.id === fontId)?.name ?? 'Font'
  const toggleSection = (id: string) => setOpenSection(prev => (prev === id ? null : id))

  // Untouched default: no Buy/Create button at all (paid and
  // free) — it pops in once something meaningful changes and
  // pops back out if the design returns to default. A verified
  // paid unlock for this exact design is the one exception, so a
  // creation paid for before this gate can still be made. Tracing
  // a logo also holds the CTA so nobody pays for a half-set design.
  const awaitingCustomisation = !customised && !unlockToken
  useCta(ctx, {
    label: paying ? 'Waiting for payment…'
      : busy ? 'Making…'
      : locked && !creationUnlocked ? `Pay ${priceStars} Stars to create`
      : locked && creationUnlocked ? 'Create TGS sticker'
      : 'Make TGS sticker',
    onClick: () => void (locked && !creationUnlocked ? payToUnlock() : make()),
    busy: busy || paying,
    disabled: awaitingCustomisation || logoBusy || shirtLogoBusy,
    hidden: awaitingCustomisation,
  })
  return (
    <section className="page">
      <div className="page-head"><p>{preset.sub}</p></div>
      {locked && (
        <div className="paid-lock-wrap">
          <button type="button" className="paid-lock-pill" aria-expanded={paidInfoOpen}
            aria-label="Paid preset details"
            onClick={() => setPaidInfoOpen(v => !v)}>
            <TelegramStar size={15} />
            <span>{creationUnlocked ? 'Paid for this creation' : `Paid · ${priceStars} Stars per creation`}</span>
            <HelpCircle size={16} aria-hidden="true" />
          </button>
          {paidInfoOpen && (
            <div className="paid-lock-tip" role="note">
              Preview with your branding is free (lightly watermarked until paid).
              Make, Send and Download unlock only after payment for this exact design.{' '}
              <strong className="paid-lock-warning">One-time payment — check your creation carefully before paying; changing the design after paying is a new creation.</strong>
            </div>
          )}
        </div>
      )}
      <div className="card editor-card grouped-card">
        
        <div className={`preset-stage checker${previewBusy ? ' is-updating' : ''}${preset.blurred && editorBlurred ? ' is-blurred' : ''}`} aria-busy={previewBusy}>
          {doc
            ? <PresetPreview document={doc} label={preset.name} presetId={preset.id} mode="editor" paused={picker !== null} />
            : <div className="preset-preview preset-preview-empty" aria-hidden="true" />}
          {preset.blurred && (
            <button type="button"
              className={`preset-blur-badge editor-blur-toggle${editorBlurred ? '' : ' is-off'}`}
              aria-pressed={!editorBlurred}
              aria-label={editorBlurred ? 'Turn off 18+ preview blur' : 'Turn on 18+ preview blur'}
              title={editorBlurred ? 'Tap to unblur' : 'Tap to blur'}
              onClick={toggleEditorBlur}>18+</button>
          )}
          {previewBusy && (
            <div className="preview-overlay" role="status" aria-live="polite">
              <Spinner size={22} />
              <span>{logoBusy ? 'Tracing logo…' : previewState === 'loading' ? 'Loading animation…' : 'Updating animation…'}</span>
            </div>
          )}
        </div>
        {preset.slotType === 'both' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Segmented columns={2} value={content}
              onChange={next => {
                // Editing focus only: switching never resets the
                // other side's words, logo, font or placement.
                setContent(next)
                // Sections that don't exist in the new focus close
                // cleanly instead of leaving an open gap behind
                // (they stay when both contents are included).
                if (!bothIncluded && next === 'logo' && (openSection === 'typeface' || (openSection === 'colours' && preset.hideAccent && !preset.monoSlot))) {
                  setOpenSection(null)
                }
              }}
              options={[{ value: 'text', label: 'Words' }, { value: 'logo', label: 'Logo / image' }]} />
            <p className="hint" role="note" style={{ margin: 0, textAlign: 'center' }}>
              {bothIncluded
                ? 'Words and logo are both included — switching keeps both.'
                : includeLogo
                  ? 'Logo included. Add words too if you want both — switching keeps your logo.'
                  : text.trim() || secondaryText.trim()
                    ? 'Words set. Add a logo too if you want both — switching keeps your words.'
                    : 'Set words, a logo, or both — switching keeps what you have set.'}
            </p>
          </div>
        )}
        {content === 'text' && preset.slotType !== 'logo' ? (
          <div className="words-block">
            <div className="words-head">
              <p className="field-label">{preset.textLabel ?? (preset.id === 'gift-notebook' ? 'Note on the page' : 'Your words')}</p>
              <span className="words-head-actions">
                {preset.maxCharsPerLine && (
                  <span className="char-count">{preset.multiline
                    ? `${textLines.length}/${maxLines} lines`
                    : `${text.length}/${maxPerLine}`}</span>
                )}
                {text !== '' && (
                  <button type="button" className="clear-text-btn" aria-label="Clear text"
                    onClick={clearText}>
                    <X size={14} aria-hidden="true" />Clear
                  </button>
                )}
              </span>
            </div>
            {preset.multiline ? (
              <div className="line-stack">
                {textLines.map((line, index) => (
                  <div className="line-row" key={index}>
                    <input className="text-input line-input" value={line} maxLength={maxPerLine}
                      ref={el => { lineInputs.current[index] = el }}
                      placeholder={index === 0
                        ? (preset.id === 'verified-badge' ? 'Your initials, e.g. AB' : preset.id === 'after-dark' ? 'e.g. CLUB' : 'Type something short and punchy')
                        : `Line ${index + 1}`}
                      aria-label={index === 0 ? 'Preset text' : `Preset text line ${index + 1}`}
                      enterKeyHint={index < maxLines - 1 ? 'next' : 'done'}
                      onChange={e => {
                        const next = [...textLines]
                        next[index] = e.target.value.replace(/\n/g, '')
                        setTextLines(next)
                      }}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          if (index < textLines.length - 1) focusLine(index + 1)
                          else addLine(index)
                        } else if (e.key === 'Backspace' && !line && textLines.length > 1) {
                          e.preventDefault()
                          removeLine(index)
                        }
                      }}
                      onPaste={e => {
                        const pasted = e.clipboardData.getData('text')
                        if (!pasted.includes('\n')) return
                        e.preventDefault()
                        const parts = pasted.replace(/\r\n?/g, '\n').split('\n')
                        const next = [...textLines]
                        next[index] = (next[index] + parts[0]).slice(0, maxPerLine)
                        next.splice(index + 1, 0, ...parts.slice(1))
                        setTextLines(next)
                        focusLine(Math.min(index + parts.length - 1, maxLines - 1))
                      }} />
                    {textLines.length > 1 && (
                      <button type="button" className="line-remove"
                        aria-label={`Remove line ${index + 1}`}
                        onClick={() => removeLine(index)}>
                        <X size={16} />
                      </button>
                    )}
                  </div>
                ))}
                {textLines.length < maxLines && (
                  <button type="button" className="add-line-btn" onClick={() => addLine()}>
                    <Plus size={16} /> Add line
                  </button>
                )}
              </div>
            ) : (
              <input className="text-input" value={text} maxLength={maxPerLine}
                inputMode={preset.numeric ? 'numeric' : undefined}
                pattern={preset.numeric ? '[0-9]*' : undefined}
                placeholder={preset.numeric ? `e.g. ${preset.defaultText || '40'}` : preset.id === 'verified-badge' ? 'Your initials, e.g. AB' : preset.id === 'identity-card' ? 'Your name' : 'Type something short and punchy'}
                aria-label={preset.numeric ? (preset.textLabel ?? 'Number') : 'Preset text'}
                onChange={e => setText(preset.numeric
                  ? e.target.value.replace(/\D/g, '').slice(0, maxPerLine)
                  : cleanText(e.target.value))} />
            )}
            {preset.textHint && <p className="hint">{preset.textHint}</p>}
            {preset.maxCharsPerLine && !preset.textHint && (
              <p className="hint">
                {preset.multiline
                  ? textLines.length < maxLines
                    ? `Each line is a row on the artwork — tap Add line for another, words auto-fit. Up to ${maxPerLine} characters a line.`
                    : `That's the most lines this artwork fits — ${maxPerLine} characters a line, auto-fitted.`
                  : `One line, up to ${maxPerLine} characters.`}
              </p>
            )}
            {preset.pushOption && (
              <div className="rows-picker">
                <span className="rows-label">Duck mood</span>
                <Segmented columns={2} value={mode} onChange={setMode}
                  options={[{ value: 'normal', label: 'Steady' }, { value: 'push', label: 'Shake it' }]} />
              </div>
            )}
          </div>
        ) : (
          <div className="logo-upload-box">
            <UploadZone accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg,.xml"
              label={logoBusy ? 'Tracing logo…' : 'Choose logo'} hint="PNG, JPG, WebP or SVG — traced into the preset"
              file={logoFile} onFile={f => void pickLogo(f)} />
            <p className="hint">{logoBusy
              ? 'Tracing your logo into the preset — watch the preview update.'
              : logoSvg
                ? 'Logo included in this design. Choose another to replace it, or remove it below.'
                : 'Transparent PNG logos work best. Need a cleaner trace first? Use PNG to SVG on Create.'}</p>
            {(logoSvg || logoFile) && !logoBusy && (
              <button type="button" className="chip chip-danger" style={{ alignSelf: 'flex-start' }}
                onClick={() => { setLogoFile(null); setLogoSvg(''); setResult(null) }}>
                Remove logo
              </button>
            )}
          </div>
        )}
        {preset.motionOption && (
          <div className="switch-row"><span>Gentle motion<small>Soft float and pulse — off keeps the exact still card</small></span>
            <Switch checked={gentleMotion} label="Gentle motion" onChange={setGentleMotion} />
          </div>
        )}
        {preset.secondary && (content === 'text' || bothIncluded) && preset.slotType !== 'logo' && (
          <div className="words-block">
            <div className="words-head">
              <p className="field-label">{preset.secondary.label}</p>
              <span className="words-head-actions">
                <span className="char-count">{preset.secondary.multiline
                  ? `${secondaryText.split('\n').length}/${preset.secondary.maxLines ?? 2} lines`
                  : `${secondaryText.length}/${preset.secondary.maxChars}`}</span>
                {secondaryText !== '' && (
                  <button type="button" className="clear-text-btn"
                    aria-label={`Clear ${preset.secondary.label}`}
                    onClick={clearSecondaryText}>
                    <X size={14} aria-hidden="true" />Clear
                  </button>
                )}
              </span>
            </div>
            {preset.secondary.multiline ? (
              <div className="line-stack">
                {secondaryText.split('\n').map((line, index) => {
                  const lines = secondaryText.split('\n')
                  const maxL = preset.secondary!.maxLines ?? 2
                  const maxC = preset.secondary!.maxCharsPerLine ?? 10
                  const setLines = (next: string[]) =>
                    setSecondaryText(next.slice(0, maxL).map(l => l.slice(0, maxC)).join('\n'))
                  return (
                    <div className="line-row" key={index}>
                      <input className="text-input line-input" value={line} maxLength={maxC}
                        placeholder={index === 0 ? (preset.secondary!.placeholder ?? 'Line 1') : `Line ${index + 1}`}
                        aria-label={index === 0 ? preset.secondary!.label : `${preset.secondary!.label} line ${index + 1}`}
                        enterKeyHint={index < maxL - 1 ? 'next' : 'done'}
                        onChange={e => {
                          const next = [...lines]
                          next[index] = e.target.value.replace(/\n/g, '')
                          setLines(next)
                        }}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            if (lines.length < maxL) {
                              const next = [...lines]
                              next.splice(index + 1, 0, '')
                              setLines(next)
                            }
                          } else if (e.key === 'Backspace' && !line && lines.length > 1) {
                            e.preventDefault()
                            setLines(lines.filter((_, i) => i !== index))
                          }
                        }} />
                      {lines.length > 1 && (
                        <button type="button" className="line-remove"
                          aria-label={`Remove ${preset.secondary!.label} line ${index + 1}`}
                          onClick={() => setLines(lines.filter((_, i) => i !== index))}>
                          <X size={16} />
                        </button>
                      )}
                    </div>
                  )
                })}
                {secondaryText.split('\n').length < (preset.secondary.maxLines ?? 2) && (
                  <button type="button" className="add-line-btn"
                    onClick={() => setSecondaryText(secondaryText + '\n')}>
                    <Plus size={16} /> Add line
                  </button>
                )}
              </div>
            ) : (
              <input className="text-input" value={secondaryText} maxLength={preset.secondary.maxChars}
                placeholder="Signed by…"
                aria-label={preset.secondary.label}
                onChange={e => setSecondaryText(e.target.value.replace(/\n/g, ' ').slice(0, preset.secondary!.maxChars))} />
            )}
            <p className="hint">{preset.secondary.multiline
              ? `${preset.secondary.hint} — up to ${preset.secondary.maxCharsPerLine ?? 10} characters a line.`
              : `${preset.secondary.hint}. Leave empty to skip it.`}</p>
          </div>
        )}
        {preset.shirt && (
          <div className="words-block">
            <div className="words-head">
              <p className="field-label">Shirt branding</p>
              <span className="char-count">optional</span>
            </div>
            <Segmented columns={3} value={shirtContent} onChange={setShirtContent}
              label="Shirt branding"
              options={[
                { value: 'keep', label: 'Keep {FIX}' },
                { value: 'logo', label: 'Logo' },
                { value: 'text', label: 'Name' },
              ]} />
            {shirtContent === 'logo' && (
              <div className="logo-upload-box">
                <UploadZone accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg,.xml"
                  label={shirtLogoBusy ? 'Tracing logo…' : 'Choose shirt logo'} hint="PNG, JPG, WebP or SVG — traced onto the shirt"
                  file={shirtLogoFile} onFile={f => void pickLogo(f, 'shirt')} />
                <p className="hint">Transparent PNG logos work best on the hoodie.</p>
              </div>
            )}
            {shirtContent === 'text' && (<>
              <input className="text-input" value={shirtText} maxLength={preset.shirt.maxChars}
                placeholder="e.g. {DEV}" aria-label="Shirt name"
                onChange={e => setShirtText(e.target.value.replace(/\n/g, '').slice(0, preset.shirt!.maxChars))} />
              <div className="swatch-block">
                <p className="field-label">Shirt name colour</p>
                <div className="swatch-row">
                  {['#ff57bb', '#ffffff', '#ffd60a', '#000000', '#2aabee', '#34c759'].map(c => (
                    <button key={c} className={`swatch${shirtColour.toLowerCase() === c ? ' is-active' : ''}`}
                      style={{ background: c }} aria-label={`Shirt name colour ${c}`} aria-pressed={shirtColour.toLowerCase() === c}
                      onClick={() => setShirtColour(c)}></button>
                  ))}
                </div>
              </div>
              <p className="hint">Short name on the hoodie — up to {preset.shirt.maxChars} characters, same typeface as the saying.</p>
            </>)}
            {shirtContent !== 'keep' && (<>
              <SliderRow icon={<Type size={17} />} tint="blue" label="Shirt size" value={shirtPlacement.size}
                display={`${shirtPlacement.size}%`} min={50} max={160}
                onChange={v => setShirtPlacement(prev => ({ ...prev, size: v }))} />
              <SliderRow icon={<MoveHorizontal size={17} />} tint="violet" label="Shirt move left / right" value={shirtPlacement.dx}
                display={`${shirtPlacement.dx}px`} min={-40} max={40}
                onChange={v => setShirtPlacement(prev => ({ ...prev, dx: v }))} />
              <SliderRow icon={<MoveVertical size={17} />} tint="pink" label="Shirt move up / down" value={shirtPlacement.dy}
                display={`${shirtPlacement.dy}px`} min={-40} max={40}
                onChange={v => setShirtPlacement(prev => ({ ...prev, dy: v }))} />
              <SliderRow icon={<RotateCw size={17} />} tint="amber" label="Shirt tilt" value={shirtPlacement.rotation}
                display={`${shirtPlacement.rotation}°`} min={-45} max={45}
                onChange={v => setShirtPlacement(prev => ({ ...prev, rotation: v }))} />
              <div className="placement-reset">
                <button type="button" className="chip"
                  disabled={shirtPlacement.size === 100 && !shirtPlacement.dx && !shirtPlacement.dy && !shirtPlacement.rotation}
                  onClick={() => setShirtPlacement({ ...defaultPlacement })}>
                  Reset shirt placement
                </button>
                <p className="hint">Centred on the shirt by default — nudge it to match your logo's angle.</p>
              </div>
            </>)}
          </div>
        )}
      </div>

      <div className="card accordion-group">
      {((preset.slotType !== 'logo' && content === 'text') || bothIncluded) && (!preset.numeric || preset.lockedStyle) && (
      <Accordion key={`typeface-${content}`} title={preset.lockedStyle ? 'Tummy typeface' : 'Typeface'} summary={[fontName]}
        open={openSection === 'typeface'} onToggle={() => toggleSection('typeface')}>
        <div className="font-grid">
          {SLOT_FONTS.map(f => (
            <button key={f.id} className={`chip${!customFont && fontId === f.id ? ' is-active' : ''}`}
              style={{ fontFamily: f.stack }} onClick={() => { setCustomFont(null); setFontId(f.id) }}>{f.name}</button>
          ))}
          <button className={`chip upload-font${customFont ? ' is-active' : ''}`} onClick={() => fontInput.current?.click()}>
            <Plus size={14} /> {customFont ? customFont.name : 'Upload font'}
          </button>
          <input ref={fontInput} type="file" accept=".ttf,.otf,.woff,.woff2,font/*" hidden
            onChange={e => { const f = e.target.files?.[0]; if (f) void pickFont(f); e.target.value = '' }} />
        </div>
        <p className="hint">{preset.lockedStyle
          ? 'This typeface is for the tummy text only — the year keeps its original digit style. Upload your own .ttf / .otf / .woff and it applies instantly.'
          : 'Clean defaults up top, display faces below. Upload your own .ttf / .otf / .woff and it applies instantly.'}</p>
      </Accordion>
      )}

      {(!((preset.hideAccent && !preset.monoSlot) && content === 'logo') || bothIncluded) && (
      <Accordion key={`colours-${content}`} title="Colours" summarySwatches={[colour, ...(preset.logoDefaultColour ? [logoColour] : []), ...(preset.hideAccent ? [] : [accent])]}
        open={openSection === 'colours'} onToggle={() => toggleSection('colours')}>
        {fixed ? (<>
          {(content === 'text' || bothIncluded) && preset.slotType !== 'logo'
            ? <>{swatchRow(preset.lockedStyle ? 'Tummy text colour' : bothIncluded && preset.monoSlot && !preset.logoDefaultColour ? 'Word & logo colour' : 'Word colour', preset.textSwatches, colour, setColour, 'colour')}
                {preset.lockedStyle && <p className="hint">Normal text colour for the tummy — the year keeps its original blue.</p>}
                {bothIncluded && preset.logoDefaultColour && swatchRow('Logo colour', preset.logoSwatches ?? preset.textSwatches, logoColour, setLogoColour, 'logoColour')}
                {bothIncluded && preset.logoDefaultColour && <p className="hint">Your logo takes the slap-mark colour by default, like the original hand print.</p>}
                {bothIncluded && !preset.monoSlot && <p className="hint">Your logo keeps its own colours here.</p>}</>
            : preset.monoSlot
              ? <>{swatchRow('Logo colour', preset.logoSwatches ?? preset.textSwatches,
                    preset.logoDefaultColour ? logoColour : colour,
                    preset.logoDefaultColour ? setLogoColour : setColour,
                    preset.logoDefaultColour ? 'logoColour' : 'colour')}
                  <p className="hint">{preset.logoDefaultColour
                    ? 'Your logo takes the slap-mark colour by default, like the original hand print.'
                    : 'Your logo takes this colour, like the name and the original artwork.'}</p></>
              : <p className="hint">Your logo keeps its own colours here.</p>}
          {!preset.hideAccent && swatchRow(preset.accentLabel ?? 'Artwork colour', preset.accentSwatches, accent, setAccent, 'accent')}
          {preset.id === 'cube-text' && (<>
            <div className="switch-row"><span>Gradient cube face</span>
              <Switch checked={gradient} label="Gradient words" onChange={setGradient} />
            </div>
            {gradient && (
              <div className="custom-colour">{colourRow('Gradient to', gradientTo, 'gradientTo')}</div>
            )}
          </>)}
        </>) : (<>
        <div className="custom-colour">
          {(content === 'text' || bothIncluded) && colourRow('Word colour', colour, 'colour')}
          {colourRow('Artwork colour', accent, 'accent')}
          {(content === 'text' || bothIncluded) && gradient && colourRow('Gradient to', gradientTo, 'gradientTo')}
          {outline && colourRow('Outline colour', outlineColour, 'outlineColour')}
        </div>
        {(content === 'text' || bothIncluded) && (
        <div className="switch-row"><span>Gradient words</span>
          <Switch checked={gradient} label="Gradient words" onChange={setGradient} />
        </div>
        )}
        <div className="switch-row"><span>Outline</span>
          <Switch checked={outline} label="Outline" onChange={setOutline} />
        </div>
        <SliderRow icon={<Shapes size={17} />} tint="green" label="Outline width" value={outlineWidth}
          display={`${outlineWidth}px`} min={1} max={20} disabled={!outline} onChange={setOutlineWidth} />
        </>)}
        {picker && (
          <Suspense fallback={null}><ColourPicker label={picker === 'colour' ? 'Words' : picker === 'logoColour' ? 'Logo' : picker === 'accent' ? 'Artwork' : picker === 'gradientTo' ? 'Gradient' : 'Outline'}
            value={pickerValue} recent={recent} onChange={pickerSet}
            onClose={finalHex => {
              setPicker(null)
              const next = [finalHex, ...recent.filter(c => c !== finalHex)].slice(0, 12)
              writeUserStorage(window.localStorage, RECENT_COLOURS_KEY, tgUserId, JSON.stringify(next))
              savePrefsPatch(ctx.tg, { recentColours: next })
            }} /></Suspense>
        )}
      </Accordion>
      )}

      <Accordion title={preset.lockedStyle ? 'Tummy fit & placement' : 'Fit & placement'}
        summary={[...(preset.slotType === 'both' ? [content === 'logo' ? 'Logo' : 'Words'] : []),
          `${size}%`, ...((dx || dy || rotation) ? [`${dx},${dy} · ${rotation}°`] : [])]}
        open={openSection === 'fit'} onToggle={() => toggleSection('fit')}>
        <SliderRow icon={<Type size={17} />} tint="blue" label="Size" value={size} display={`${size}%`} min={50} max={160} onChange={setSize} />
        {(!fixed || preset.placement) ? (<>
        <SliderRow icon={<MoveHorizontal size={17} />} tint="violet" label="Move left / right" value={dx} display={`${dx}px`} min={-offsetRange} max={offsetRange} onChange={setDx} />
        <SliderRow icon={<MoveVertical size={17} />} tint="pink" label="Move up / down" value={dy} display={`${dy}px`} min={-offsetRange} max={offsetRange} onChange={setDy} />
        <SliderRow icon={<RotateCw size={17} />} tint="amber" label="Tilt" value={rotation} display={`${rotation}°`} min={-45} max={45} onChange={setRotation} />
        <div className="placement-reset">
          <button type="button" className="chip"
            disabled={size === 100 && !dx && !dy && !rotation}
            onClick={() => setPlacement({ ...defaultPlacement })}>
            Reset placement
          </button>
          <p className="hint">{preset.lockedStyle
            ? 'Centred on the tummy by default — size, nudge and tilt the tummy text here. The year never moves.'
            : `Centred by default — nudge ${content === 'logo' ? 'the logo' : 'the words'} from centre, tilt to match its angle. Words and logo each keep their own placement, and both apply when both are included.`}</p>
        </div>
        </>) : (
        <p className="hint">Placement is locked to the artwork so words never drift off it — size is yours to play with.</p>
        )}
      </Accordion>

      <Accordion title="Output" summary={[target === 'sticker' ? 'Sticker 512' : 'Emoji 100']}
        open={openSection === 'output'} onToggle={() => toggleSection('output')}>
        <Segmented columns={2} value={target} onChange={setTarget}
          options={[{ value: 'sticker', label: 'Sticker 512' }, { value: 'emoji', label: 'Emoji 100' }]} />
        <p className="hint">TGS is always a 512×512 canvas at 60 FPS (Telegram scales emoji down), looped, max 64 KB. PNG and WebP stills keep a transparent background.</p>
      </Accordion>
      </div>


      {hasEdits && (
        <div className="card grouped-card reset-card">
          <button type="button" className="inset-row reset-sticker-row"
            disabled={busy || paying || logoBusy || shirtLogoBusy}
            onClick={resetSticker}>
            <span className="row-icon reset-sticker-icon" aria-hidden="true">
              <RotateCcw size={20} />
            </span>
            <span className="row-text">
              <strong>Reset sticker</strong>
              <small>Clear text, logo and styles back to preset defaults</small>
            </span>
          </button>
        </div>
      )}

      {result && result.signature === resultSignature && (
        <section className="card result-card grouped-card">
          <p className="result-meta">TGS ready · {formatBytes(result.bytes)} · {preset.name}</p>
          <SendRow ctx={ctx} blob={result.tgs} filename={`${preset.id}.tgs`} type="application/x-tgsticker" label="TGS"
            paid={{ presetId: preset.id, unlockToken, creationParams: presetParams('export') }} />
          <DownloadButtons ctx={ctx} files={[
            { blob: result.png, filename: `${preset.id}.png`, type: 'image/png', label: 'PNG still' },
            { blob: result.webp, filename: `${preset.id}.webp`, type: 'image/webp', label: 'WebP still' },
          ]} />
        </section>
      )}
    </section>
  )
}

