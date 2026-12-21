/* Real template-effect renderer (v4.3).
   Draws styled text per-letter on canvas at a loop phase (0..1) so the
   exported WebM video sticker shows the actual template effect — typing,
   water, cube, glitch, neon… — not just a motion-preset approximation.
   Every effect is a pure function of phase with integer cycle counts, so
   frame 0 and frame N match and the 3s loop is seamless. */

export type TextFxStyle = 'ribbon' | 'bold' | 'pill' | 'outline' | 'shadow'
export type TextFxOptions = {
  text: string
  style: TextFxStyle
  fx: string
  fontStack: string
  fontFamily: string
  textColour: string
  bgColour: string
  fontSizeScale?: number
  size: number // 512 sticker / 100 emoji
}

export const FX_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'pop', label: 'Pop' }, { value: 'wave', label: 'Wave' },
  { value: 'water', label: 'Water' }, { value: 'type', label: 'Typing' },
  { value: 'cube', label: 'Cube' }, { value: 'fire', label: 'Fire' },
  { value: 'neon', label: 'Neon' }, { value: 'glitch', label: 'Glitch' },
  { value: 'rainbow', label: 'Rainbow' }, { value: 'jelly', label: 'Jelly' },
  { value: 'bounce', label: 'Bounce' }, { value: 'spin', label: 'Spin' },
  { value: 'bubble', label: 'Bubble' }, { value: 'ice', label: 'Ice' },
  { value: 'gold', label: 'Gold' }, { value: 'chrome', label: 'Chrome' },
  { value: 'pixel', label: 'Pixel' }, { value: 'retro', label: 'Retro' },
  { value: 'candy', label: 'Candy' }, { value: 'cloud', label: 'Cloud' },
  { value: 'lava', label: 'Lava' }, { value: 'midnight', label: 'Midnight' },
  { value: 'sunset', label: 'Sunset' }, { value: 'forest', label: 'Forest' },
  { value: 'ribbon', label: 'Ribbon' }, { value: 'outline', label: 'Outline' },
  { value: 'shadow', label: 'Shadow' },
]

const TAU = Math.PI * 2
const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

function layout(ctx: CanvasRenderingContext2D, opts: TextFxOptions) {
  const size = opts.size
  const words = opts.text.trim().split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    if ((line + ' ' + w).trim().length > 10 && line) { lines.push(line); line = w }
    else line = (line + ' ' + w).trim()
  }
  if (line) lines.push(line)
  const shown = lines.length ? lines : ['Sticker']
  let fontSize = Math.round(size * 0.3 * (opts.fontSizeScale ?? 1))
  const setFont = () => { ctx.font = `800 ${fontSize}px ${opts.fontStack}` }
  setFont()
  while (fontSize > size * 0.05 && Math.max(...shown.map(l => ctx.measureText(l).width)) > size * 0.76) {
    fontSize -= Math.max(1, Math.round(size * 0.01)); setFont()
  }
  const lineH = fontSize * 1.12
  return { shown, fontSize, lineH, blockH: lineH * shown.length }
}

/** How many characters the typing effect shows at this phase. */
export function typedCount(total: number, phase: number): number {
  if (phase < 0.45) return Math.round(total * (phase / 0.45))
  if (phase < 0.75) return total
  if (phase < 0.95) return Math.round(total * (1 - (phase - 0.75) / 0.2))
  return 0
}

function gradientFill(ctx: CanvasRenderingContext2D, colours: string[], phase: number, size: number) {
  const shift = ((phase % 1) * 2 - 0.5) * size
  const g = ctx.createLinearGradient(-size / 2 + shift, -size / 4, size / 2 + shift, size / 4)
  colours.forEach((c, i) => g.addColorStop(i / (colours.length - 1), c))
  return g
}

export function drawTextFxFrame(ctx: CanvasRenderingContext2D, opts: TextFxOptions, phase: number) {
  const { size, fx, style } = opts
  const p = ((phase % 1) + 1) % 1
  const t = p * TAU
  ctx.clearRect(0, 0, size, size)
  ctx.save()
  ctx.translate(size / 2, size / 2)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'

  const { shown, fontSize, lineH, blockH } = layout(ctx, opts)
  const totalChars = shown.join(' ').length

  /* Whole-word transform per effect. */
  let alpha = 1
  if (fx === 'spin') ctx.rotate(t)
  else if (fx === 'cube') {
    const flip = Math.cos(t)
    ctx.transform(Math.max(0.22, Math.abs(flip)), Math.sin(t) * 0.16, 0, 1, 0, Math.sin(t * 2) * size * 0.012)
  } else if (fx === 'pop') {
    const s = 1 + Math.sin(t * 2) * 0.07
    ctx.scale(s, 2 - s > 1.14 ? 1 : 1 - Math.sin(t * 2) * 0.045)
    ctx.rotate(Math.sin(t * 2) * 0.03)
  } else if (fx === 'jelly' || fx === 'candy') {
    ctx.scale(1 + Math.sin(t * 2) * 0.09, 1 - Math.sin(t * 2) * 0.11)
  } else if (fx === 'bubble' || fx === 'cloud') {
    const s = 1 + Math.sin(t * 2) * 0.035
    ctx.translate(0, Math.sin(t) * size * 0.02); ctx.scale(s, s)
  } else if (fx === 'sunset' || fx === 'forest' || fx === 'ribbon') {
    ctx.rotate(Math.sin(t) * 0.028)
    if (style === 'ribbon') ctx.rotate(-0.06)
  } else if (style === 'ribbon') ctx.rotate(-0.06)
  if (fx === 'neon' || fx === 'midnight') {
    const step = Math.floor(p * 24) % 24
    alpha = fx === 'neon'
      ? ([3, 4, 11, 17].includes(step) ? 0.45 : 1)
      : 0.82 + 0.18 * Math.sin(t * 2)
  }
  ctx.globalAlpha = alpha

  /* Background shape for pill / ribbon styles. */
  const maxLineW = Math.max(...shown.map(l => ctx.measureText(l).width))
  if (style === 'pill' || style === 'ribbon') {
    const w = style === 'ribbon' ? size * 0.92 : Math.min(size * 0.94, maxLineW + fontSize * 0.9)
    const h = blockH + fontSize * 0.55
    ctx.fillStyle = opts.bgColour
    if (fx === 'cloud') { ctx.shadowColor = 'rgba(120,170,255,.55)'; ctx.shadowBlur = size * 0.05 }
    ctx.beginPath()
    ctx.roundRect(-w / 2, -h / 2, w, h, style === 'pill' ? h / 2 : size * 0.045)
    ctx.fill()
    ctx.shadowBlur = 0
  }

  /* Per-letter drawing. */
  let charIndex = 0
  const visible = fx === 'type' ? typedCount(totalChars, p) : Infinity
  shown.forEach((lineText, li) => {
    const lineWidth = ctx.measureText(lineText).width
    let x = -lineWidth / 2
    const yBase = -blockH / 2 + lineH * (li + 0.5)
    for (const ch of lineText) {
      const w = ctx.measureText(ch).width
      const cx = x + w / 2
      x += w
      const i = charIndex++
      if (ch === ' ') continue
      if (i >= visible) continue

      let dx = 0, dy = 0, rot = 0, sx = 1, sy = 1, skew = 0
      const wavePhase = t * 2 - i * 0.7
      if (fx === 'wave' || fx === 'ribbon') { dy = Math.sin(wavePhase) * fontSize * 0.11; rot = Math.sin(wavePhase) * 0.06 }
      else if (fx === 'water') { dy = Math.sin(wavePhase) * fontSize * 0.09; skew = Math.sin(wavePhase) * 0.22; rot = Math.sin(wavePhase) * 0.04 }
      else if (fx === 'bounce') { dy = -Math.abs(Math.sin(t * 2 - i * 0.45)) * fontSize * 0.22; sy = 1 + Math.cos(t * 2 - i * 0.45) * 0.08 }
      else if (fx === 'fire' || fx === 'lava') {
        dy = Math.sin(t * 6 - i * 1.3) * fontSize * 0.035
        sy = 1 + Math.sin(t * 6 - i) * 0.07; rot = Math.sin(t * 4 - i) * 0.025
      } else if (fx === 'bubble' || fx === 'cloud') dy = Math.sin(t * 2 - i * 0.6) * fontSize * 0.05
      else if (fx === 'jelly' || fx === 'candy') dy = Math.sin(t * 2 - i * 0.5) * fontSize * 0.04
      else if (fx === 'pixel') dy = (Math.floor(p * 12 + i) % 2 === 0 ? -1 : 1) * fontSize * 0.045
      else if (fx === 'rainbow') dy = Math.sin(wavePhase) * fontSize * 0.07
      else if (fx === 'glitch') {
        const step = Math.floor(p * 30)
        dx = ((step * 7 + i * 3) % 5 - 2) * fontSize * 0.012
        dy = ((step * 5 + i) % 3 - 1) * fontSize * 0.014
      }

      ctx.save()
      ctx.translate(cx + dx, yBase + dy)
      ctx.rotate(rot)
      ctx.transform(sx, 0, skew, sy, 0, 0)

      const draw = (fill: string | CanvasGradient, stroke?: string, lw = 0, ox = 0, oy = 0) => {
        if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.strokeText(ch, ox, oy) }
        ctx.fillStyle = fill; ctx.fillText(ch, ox, oy)
      }
      const baseFill = (): string | CanvasGradient => {
        if (fx === 'rainbow') return `hsl(${(i * 42 + p * 360) % 360} 92% 58%)`
        if (fx === 'fire') return gradientFill(ctx, ['#ffe259', '#ff7518', '#e63b12'], p, size)
        if (fx === 'lava') return gradientFill(ctx, ['#ffb347', '#e63b12', '#7a1005'], p, size)
        if (fx === 'ice') return gradientFill(ctx, ['#e8fbff', '#7dd3fc', '#ffffff', '#38bdf8'], p, size)
        if (fx === 'gold') return gradientFill(ctx, ['#fff3b0', '#f5c542', '#b8860b', '#ffe98a'], p, size)
        if (fx === 'chrome') return gradientFill(ctx, ['#f8fafc', '#94a3b8', '#ffffff', '#64748b'], p, size)
        if (fx === 'sunset') return gradientFill(ctx, ['#ffd166', '#ff7b54', '#c9184a'], p, size)
        if (fx === 'forest') return gradientFill(ctx, ['#bbf7d0', '#22c55e', '#166534'], p, size)
        if (fx === 'candy') return i % 2 ? '#ffffff' : opts.textColour
        return style === 'pill' || style === 'ribbon' || style === 'shadow' ? opts.textColour : opts.textColour
      }

      if (fx === 'neon' || fx === 'midnight') {
        ctx.shadowColor = opts.bgColour; ctx.shadowBlur = fontSize * 0.32
        draw('rgba(255,255,255,.06)', opts.bgColour, fontSize * 0.07)
        ctx.shadowBlur = fontSize * 0.16
        draw('rgba(255,255,255,.9)')
        ctx.shadowBlur = 0
      } else if (fx === 'fire' || fx === 'lava') {
        ctx.shadowColor = fx === 'fire' ? 'rgba(255,110,0,.85)' : 'rgba(220,40,0,.8)'
        ctx.shadowBlur = fontSize * 0.22
        draw(baseFill(), 'rgba(90,10,0,.55)', fontSize * 0.06)
        ctx.shadowBlur = 0
      } else if (fx === 'glitch') {
        const off = fontSize * (0.045 + 0.03 * Math.abs(Math.sin(t * 3)))
        draw('rgba(255,0,80,.75)', undefined, 0, -off, 0)
        draw('rgba(0,229,255,.75)', undefined, 0, off, 0)
        draw(style === 'pill' || style === 'ribbon' ? opts.textColour : '#111827')
      } else if (fx === 'retro') {
        const cols = ['#e4572e', '#f2c879', '#2a9d8f']
        cols.forEach((c, k) => draw(c, undefined, 0, fontSize * 0.045 * (k + 1), fontSize * 0.055 * (k + 1)))
        draw(opts.textColour, 'rgba(255,255,255,.85)', fontSize * 0.07)
      } else if (style === 'outline' || fx === 'outline') {
        const lw = fontSize * (0.13 + 0.045 * Math.sin(t * 2))
        draw('rgba(255,255,255,0.05)', opts.bgColour, lw)
      } else if (style === 'shadow' || fx === 'shadow') {
        const off = fontSize * (0.07 + 0.025 * Math.sin(t * 2))
        draw(opts.bgColour, undefined, 0, off, off * 1.25)
        draw(baseFill(), 'rgba(255,255,255,.88)', fontSize * 0.09)
      } else if (style === 'pill' || style === 'ribbon') {
        draw(baseFill())
      } else {
        draw(baseFill(), 'rgba(255,255,255,.92)', fontSize * 0.14)
      }
      ctx.restore()
    }
    charIndex += 1 // the space between lines counts for typing reveal
  })

  /* Typing caret after the last visible character. */
  if (fx === 'type' && Math.floor(p * 6) % 2 === 0) {
    const lastLine = shown[shown.length - 1]
    const lineWidth = ctx.measureText(lastLine).width
    const shownText = shown.join(' ').slice(0, Math.min(visible, totalChars))
    const lastShownLine = shownText.split(' ').pop() || ''
    const caretX = style === 'pill' || style === 'ribbon'
      ? -lineWidth / 2 + ctx.measureText(lastShownLine).width + fontSize * 0.08
      : ctx.measureText(lastShownLine).width / 2 + fontSize * 0.08
    ctx.fillStyle = style === 'pill' || style === 'ribbon' ? opts.textColour : opts.bgColour
    ctx.fillRect(caretX, -fontSize * 0.42, Math.max(2, fontSize * 0.055), fontSize * 0.84)
  }
  ctx.restore()
}

export type RecordedFx = { blob: Blob; mime: string; alphaAttempted: boolean }

/** Record one seamless 3s loop as WebM (Telegram video-sticker spec:
    512/100 canvas, ≤3s, ≤30fps, target ≤256 KB, VP9 alpha where the
    browser encoder supports it). Recording is realtime (~3s). */
export async function recordTextFxWebM(
  opts: TextFxOptions,
  onProgress?: (fraction: number) => void,
): Promise<RecordedFx> {
  if (typeof MediaRecorder === 'undefined' || !('captureStream' in HTMLCanvasElement.prototype)) {
    throw new Error('Video recording is not supported in this browser/WebView, so the animated effect cannot be exported here.')
  }
  try { await document.fonts.load(`800 100px "${opts.fontFamily}"`) } catch { /* fallback stack */ }
  const canvas = document.createElement('canvas')
  canvas.width = opts.size; canvas.height = opts.size
  const ctx = canvas.getContext('2d', { alpha: true })!
  drawTextFxFrame(ctx, opts, 0)
  const stream = (canvas as HTMLCanvasElement & { captureStream: (fps: number) => MediaStream }).captureStream(30)
  const candidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
  const mime = candidates.find(m => MediaRecorder.isTypeSupported(m)) || ''
  const recorder = new MediaRecorder(stream, {
    ...(mime ? { mimeType: mime } : {}),
    videoBitsPerSecond: opts.size <= 100 ? 170_000 : 540_000,
  })
  const chunks: Blob[] = []
  recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
  const done = new Promise<Blob>(res => { recorder.onstop = () => res(new Blob(chunks, { type: 'video/webm' })) })
  const durationMs = 3000
  recorder.start(100)
  const t0 = performance.now()
  await new Promise<void>(resolve => {
    const frame = () => {
      const elapsed = performance.now() - t0
      const phase = clamp01(elapsed / durationMs)
      drawTextFxFrame(ctx, opts, phase >= 1 ? 0 : phase)
      onProgress?.(phase)
      if (elapsed < durationMs) requestAnimationFrame(frame)
      else resolve()
    }
    requestAnimationFrame(frame)
  })
  recorder.stop()
  const blob = await done
  stream.getTracks().forEach(track => track.stop())
  return { blob, mime: mime || 'video/webm', alphaAttempted: mime.includes('vp9') }
}
