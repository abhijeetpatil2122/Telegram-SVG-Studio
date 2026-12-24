export type ArtworkTarget = 'sticker' | 'emoji'

export type PreparedArtwork = {
  /** PNG sent to the vectorizer for raster artwork; original file for SVG. */
  upload: Blob
  uploadType: string
  /** Browser-renderable artwork used for static exports and previews. */
  renderSource: Blob
  sourceWidth: number
  sourceHeight: number
  hasTransparency: boolean
  backgroundRemoved: boolean
  trimmed: boolean
  /** Shown in export details, e.g. when an SVG had to be rasterized first. */
  sourceNote?: string
}

export function isSvgDocument(file: Blob & { name?: string }): boolean {
  return file.type === 'image/svg+xml' ||
    file.type === 'application/xml' ||
    file.type === 'text/xml' ||
    /\.(?:svg|xml)$/i.test(file.name || '')
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      blob => blob ? resolve(blob) : reject(new Error(`This browser could not encode ${type}.`)),
      type,
      quality,
    )
  })
}

export const MAX_RASTER_EDGE = 1024
/* Internal transport ceiling for one server request (platform body
   limit), NOT a user-facing upload restriction: the pipeline below
   downscales/compresses any input to fit it instead of rejecting. */
const TRANSPORT_BYTES = 3_800_000

/** Losslessly-ish shrink SVG text: drop comments/metadata/editor
    cruft and trim number precision. Used so large designer SVGs fit
    the transport ceiling without being rejected. */
export function shrinkSvgText(source: string): string {
  return source
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<metadata[\s\S]*?<\/metadata>/gi, '')
    .replace(/<sodipodi:namedview[\s\S]*?(?:\/>|<\/sodipodi:namedview>)/gi, '')
    .replace(/\s(?:inkscape|sodipodi|sketch|figma):[a-z-]+="[^"]*"/gi, '')
    .replace(/-?\d+\.\d{3,}/g, m => String(Math.round(Number(m) * 100) / 100))
    .replace(/>\s+</g, '><')
    .trim()
}

async function decodeImage(source: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if ('createImageBitmap' in window) {
    try {
      // Ask the decoder itself to downscale: a 50 MP phone photo never
      // materialises at full size in memory on a low-end device.
      return await createImageBitmap(source, {
        resizeWidth: MAX_RASTER_EDGE, resizeQuality: 'high',
      } as ImageBitmapOptions)
    } catch {
      try { return await createImageBitmap(source) } catch { /* fall through */ }
    }
  }
  const url = URL.createObjectURL(source)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return image
  } catch {
    throw new Error('This PNG could not be decoded. Try a different PNG file.')
  } finally {
    URL.revokeObjectURL(url)
  }
}

function imageSize(image: ImageBitmap | HTMLImageElement): { width: number; height: number } {
  if ('naturalWidth' in image) return { width: image.naturalWidth, height: image.naturalHeight }
  return { width: image.width, height: image.height }
}

async function svgRenderSource(file: File): Promise<{ blob: Blob; width: number; height: number; source: string }> {
  const source = await file.text()
  if (!/<svg\b/i.test(source) || /<!DOCTYPE|<!ENTITY/i.test(source)) {
    throw new Error('This XML file does not contain a supported SVG document.')
  }
  const root = source.match(/<svg\b([^>]*)>/i)
  const viewBox = root?.[1].match(/\bviewBox\s*=\s*["']([^"']+)["']/i)?.[1]
    ?.trim().split(/[ ,]+/).map(Number)
  const widthAttr = Number(root?.[1].match(/\bwidth\s*=\s*["']([\d.]+)/i)?.[1])
  const heightAttr = Number(root?.[1].match(/\bheight\s*=\s*["']([\d.]+)/i)?.[1])
  const width = Number.isFinite(widthAttr) && widthAttr > 0 ? widthAttr : viewBox?.length === 4 ? viewBox[2] : 512
  const height = Number.isFinite(heightAttr) && heightAttr > 0 ? heightAttr : viewBox?.length === 4 ? viewBox[3] : 512
  // Render at up to 1024 px so small icon SVGs rasterize crisply for static
  // exports and for the raster fallback below, instead of being decoded at
  // their tiny intrinsic size and upscaled blurry.
  const renderScale = 1024 / Math.max(width, height)
  const renderWidth = Math.max(1, Math.round(width * renderScale))
  const renderHeight = Math.max(1, Math.round(height * renderScale))
  let blob: Blob = new Blob([source], { type: 'image/svg+xml' })
  if (root) {
    let attrs = root[1]
      .replace(/\swidth\s*=\s*["'][^"']*["']/i, '')
      .replace(/\sheight\s*=\s*["'][^"']*["']/i, '')
    if (viewBox?.length !== 4) attrs += ` viewBox="0 0 ${width} ${height}"`
    const adjusted = `<svg${attrs} width="${renderWidth}" height="${renderHeight}">`
    blob = new Blob([source.replace(root[0], adjusted)], { type: 'image/svg+xml' })
  }
  return { blob, width, height, source }
}

/** SVG features the vector exporter cannot flatten; these rasterize first. */
const SVG_RASTER_FALLBACK = /<(?:text|image|foreignObject|clipPath|mask|filter|pattern|animate|animateTransform|script)\b/i

function removeEdgeBackground(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  tolerance: number,
): boolean {
  const corners = [
    0,
    (width - 1) * 4,
    ((height - 1) * width) * 4,
    ((height - 1) * width + width - 1) * 4,
  ]
  const opaqueCorners = corners.filter(index => pixels[index + 3] > 16)
  if (!opaqueCorners.length) return false
  const background = [0, 1, 2].map(channel => {
    const values = opaqueCorners.map(index => pixels[index + channel]).sort((a, b) => a - b)
    return values[Math.floor(values.length / 2)]
  })
  const maxDistance = 18 + tolerance * 1.65
  const visited = new Uint8Array(width * height)
  const queue = new Int32Array(width * height)
  let head = 0
  let tail = 0
  let changed = false

  const distanceAt = (pixel: number) => {
    const index = pixel * 4
    if (pixels[index + 3] <= 16) return 0
    return Math.hypot(
      pixels[index] - background[0],
      pixels[index + 1] - background[1],
      pixels[index + 2] - background[2],
    )
  }
  const enqueue = (pixel: number) => {
    if (visited[pixel]) return
    if (distanceAt(pixel) > maxDistance) return
    visited[pixel] = 1
    queue[tail++] = pixel
  }

  for (let x = 0; x < width; x++) {
    enqueue(x)
    enqueue((height - 1) * width + x)
  }
  for (let y = 0; y < height; y++) {
    enqueue(y * width)
    enqueue(y * width + width - 1)
  }

  while (head < tail) {
    const pixel = queue[head++]
    const x = pixel % width
    const y = Math.floor(pixel / width)
    const index = pixel * 4
    const distance = distanceAt(pixel)
    const feather = Math.max(0, Math.min(1, (distance - maxDistance * 0.55) / Math.max(1, maxDistance * 0.45)))
    const nextAlpha = Math.round(pixels[index + 3] * feather)
    if (nextAlpha !== pixels[index + 3]) changed = true
    pixels[index + 3] = nextAlpha
    if (x > 0) enqueue(pixel - 1)
    if (x + 1 < width) enqueue(pixel + 1)
    if (y > 0) enqueue(pixel - width)
    if (y + 1 < height) enqueue(pixel + width)
  }
  return changed
}

function trimTransparent(
  canvas: HTMLCanvasElement,
  context: CanvasRenderingContext2D,
): { canvas: HTMLCanvasElement; trimmed: boolean } {
  const { width, height } = canvas
  const pixels = context.getImageData(0, 0, width, height).data
  let minX = width, minY = height, maxX = -1, maxY = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3] > 8) {
        minX = Math.min(minX, x); minY = Math.min(minY, y)
        maxX = Math.max(maxX, x); maxY = Math.max(maxY, y)
      }
    }
  }
  if (maxX < minX || maxY < minY) throw new Error('The artwork is fully transparent.')
  const margin = 2
  minX = Math.max(0, minX - margin); minY = Math.max(0, minY - margin)
  maxX = Math.min(width - 1, maxX + margin); maxY = Math.min(height - 1, maxY + margin)
  if (minX === 0 && minY === 0 && maxX === width - 1 && maxY === height - 1) {
    return { canvas, trimmed: false }
  }
  const output = document.createElement('canvas')
  output.width = maxX - minX + 1
  output.height = maxY - minY + 1
  const outputContext = output.getContext('2d', { alpha: true })
  if (!outputContext) throw new Error('Canvas is not available on this device.')
  outputContext.drawImage(canvas, minX, minY, output.width, output.height, 0, 0, output.width, output.height)
  return { canvas: output, trimmed: true }
}

async function prepareRasterBlob(
  source: Blob,
  options: { removeBackground: boolean; tolerance: number },
  sourceNote?: string,
): Promise<PreparedArtwork> {
  const image = await decodeImage(source)
  const original = imageSize(image)
  if (!original.width || !original.height) throw new Error('The image dimensions could not be read.')
  const longest = Math.max(original.width, original.height)
  // Downscale huge artwork for tracing; upscale small icons (up to 4x) so
  // the tracer sees a smooth anti-aliased alpha field instead of a coarse
  // staircase it would faithfully reproduce as wavy outlines.
  const scale = longest > MAX_RASTER_EDGE
    ? MAX_RASTER_EDGE / longest
    : longest < 512
      ? Math.min(4, 512 / longest)
      : 1
  const width = Math.max(1, Math.round(original.width * scale))
  const height = Math.max(1, Math.round(original.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { alpha: true, willReadFrequently: true })
  if (!context) throw new Error('Canvas is not available on this device.')
  context.clearRect(0, 0, width, height)
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, width, height)
  if ('close' in image) image.close()

  let backgroundRemoved = false
  if (options.removeBackground) {
    const imageData = context.getImageData(0, 0, width, height)
    backgroundRemoved = removeEdgeBackground(imageData.data, width, height, options.tolerance)
    if (backgroundRemoved) context.putImageData(imageData, 0, 0)
  }

  const trimmedResult = trimTransparent(canvas, context)
  const finalCanvas = trimmedResult.canvas
  const finalContext = finalCanvas.getContext('2d', { alpha: true, willReadFrequently: true })
  if (!finalContext) throw new Error('Canvas is not available on this device.')
  const pixels = finalContext.getImageData(0, 0, finalCanvas.width, finalCanvas.height).data
  let hasTransparency = false
  for (let index = 3; index < pixels.length; index += 4) {
    if (pixels[index] < 255) { hasTransparency = true; break }
  }
  const sourceWidth = finalCanvas.width
  const sourceHeight = finalCanvas.height
  let png = await canvasBlob(finalCanvas, 'image/png')
  // No user-facing size rejection: if the prepared PNG is too big for
  // one server request, step the raster down and re-encode until it
  // fits. Stickers render at 512px, so tracing input stays plenty.
  let work = finalCanvas
  while (png.size > TRANSPORT_BYTES && Math.max(work.width, work.height) > 256) {
    const next = document.createElement('canvas')
    next.width = Math.max(1, Math.round(work.width * 0.75))
    next.height = Math.max(1, Math.round(work.height * 0.75))
    const nextContext = next.getContext('2d', { alpha: true })
    if (!nextContext) break
    nextContext.imageSmoothingEnabled = true
    nextContext.imageSmoothingQuality = 'high'
    nextContext.drawImage(work, 0, 0, next.width, next.height)
    if (work !== finalCanvas) { work.width = 0; work.height = 0 }
    work = next
    png = await canvasBlob(work, 'image/png')
  }
  // Release the big backing stores promptly; low-end WebViews are slow
  // to reclaim canvas memory on their own.
  canvas.width = 0; canvas.height = 0
  if (finalCanvas !== canvas) { finalCanvas.width = 0; finalCanvas.height = 0 }
  if (work !== finalCanvas && work !== canvas) { work.width = 0; work.height = 0 }
  return {
    upload: png,
    uploadType: 'image/png',
    renderSource: png,
    sourceWidth,
    sourceHeight,
    hasTransparency,
    backgroundRemoved,
    trimmed: trimmedResult.trimmed,
    sourceNote,
  }
}


/**
 * Inline browser-computed presentation styles into a clean SVG before
 * upload. The browser resolves the full CSS cascade (classes, variables,
 * currentColor, inheritance) exactly as a designer tool would, so the
 * server converter receives explicit paint attributes instead of having
 * to guess at stylesheet rules it only partly supports.
 */
function inlineComputedSvgStyles(source: string): string {
  try {
    const doc = new DOMParser().parseFromString(source, 'image/svg+xml')
    const root = doc.documentElement
    if (!root || root.tagName.toLowerCase() !== 'svg') return source
    const host = document.createElement('div')
    host.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;visibility:hidden'
    const imported = document.importNode(root, true) as unknown as SVGSVGElement
    host.appendChild(imported)
    document.body.appendChild(host)
    try {
      const paintProps: Array<[string, string]> = [
        ['fill', 'fill'], ['stroke', 'stroke'], ['opacity', 'opacity'],
        ['fillOpacity', 'fill-opacity'], ['strokeOpacity', 'stroke-opacity'],
        ['strokeWidth', 'stroke-width'], ['strokeLinecap', 'stroke-linecap'],
        ['strokeLinejoin', 'stroke-linejoin'], ['strokeMiterlimit', 'stroke-miterlimit'],
        ['strokeDasharray', 'stroke-dasharray'], ['fillRule', 'fill-rule'],
        ['stopColor', 'stop-color'], ['stopOpacity', 'stop-opacity'],
      ]
      const elements = [imported, ...Array.from(imported.querySelectorAll('*'))]
      for (const el of elements) {
        const style = getComputedStyle(el as Element)
        if (style.display === 'none' && el !== imported) {
          el.remove()
          continue
        }
        for (const [prop, attr] of paintProps) {
          const value = (style as unknown as Record<string, string>)[prop]
          if (!value) continue
          // Keep gradient references as authored; computed style may
          // rewrite url(#id) into an absolute URL.
          const authored = el.getAttribute(attr)
          if (authored && /url\(/.test(authored)) continue
          el.setAttribute(attr, value)
        }
        el.removeAttribute('class')
        el.removeAttribute('style')
      }
      imported.querySelectorAll('style').forEach(node => node.remove())
      return new XMLSerializer().serializeToString(imported)
    } finally {
      host.remove()
    }
  } catch {
    return source
  }
}

export async function prepareArtwork(
  file: File,
  options: { removeBackground: boolean; tolerance: number },
): Promise<PreparedArtwork> {
  // No arbitrary upload-size rejection: only Telegram's output limits
  // apply. Large inputs are downscaled/compressed by the pipeline.
  if (isSvgDocument(file)) {
    const svg = await svgRenderSource(file)
    if (SVG_RASTER_FALLBACK.test(svg.source)) {
      // Text, embedded images, clips, masks, filters and patterns cannot be
      // flattened to Telegram-safe vectors directly. The browser renders
      // them exactly, so rasterize at 1024 px and trace that instead of
      // rejecting design-tool SVGs outright.
      return prepareRasterBlob(
        svg.blob,
        options,
        'SVG rendered first (text/clip/mask/filter), then traced',
      )
    }
    const inlined = shrinkSvgText(inlineComputedSvgStyles(svg.source))
    if (inlined.length > TRANSPORT_BYTES) {
      // Extremely detailed vector: render + trace it down to sticker
      // scale instead of rejecting it for file size.
      return prepareRasterBlob(
        svg.blob,
        options,
        'Detailed SVG rendered first, then traced at sticker scale',
      )
    }
    return {
      upload: new Blob([inlined], { type: 'image/svg+xml' }),
      uploadType: 'image/svg+xml',
      renderSource: svg.blob,
      sourceWidth: svg.width,
      sourceHeight: svg.height,
      hasTransparency: true,
      backgroundRemoved: false,
      trimmed: false,
    }
  }

  return prepareRasterBlob(file, options)
}

export async function renderStaticExport(
  prepared: PreparedArtwork,
  target: ArtworkTarget,
  format: 'webp' | 'png',
  padding: number,
): Promise<{ blob: Blob; width: number; height: number; hasTransparency: boolean }> {
  const image = await decodeImage(prepared.renderSource)
  const source = imageSize(image)
  const sourceWidth = source.width || prepared.sourceWidth
  const sourceHeight = source.height || prepared.sourceHeight
  const safePadding = Math.max(0, Math.min(0.2, padding))

  let canvasWidth: number
  let canvasHeight: number
  if (target === 'emoji') {
    canvasWidth = 100
    canvasHeight = 100
  } else {
    const scale = 512 / Math.max(sourceWidth, sourceHeight)
    canvasWidth = Math.max(1, Math.round(sourceWidth * scale))
    canvasHeight = Math.max(1, Math.round(sourceHeight * scale))
    if (canvasWidth >= canvasHeight) canvasWidth = 512
    else canvasHeight = 512
  }

  const availableWidth = canvasWidth * (1 - safePadding * 2)
  const availableHeight = canvasHeight * (1 - safePadding * 2)
  const drawScale = Math.min(availableWidth / sourceWidth, availableHeight / sourceHeight)
  const drawWidth = Math.max(1, Math.round(sourceWidth * drawScale))
  const drawHeight = Math.max(1, Math.round(sourceHeight * drawScale))
  const canvas = document.createElement('canvas')
  canvas.width = canvasWidth
  canvas.height = canvasHeight
  const context = canvas.getContext('2d', { alpha: true, willReadFrequently: true })
  if (!context) throw new Error('Canvas is not available on this device.')
  context.clearRect(0, 0, canvasWidth, canvasHeight)
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(
    image,
    Math.round((canvasWidth - drawWidth) / 2),
    Math.round((canvasHeight - drawHeight) / 2),
    drawWidth,
    drawHeight,
  )
  if ('close' in image) image.close()

  const pixels = context.getImageData(0, 0, canvasWidth, canvasHeight).data
  let hasTransparency = false
  for (let index = 3; index < pixels.length; index += 4) {
    if (pixels[index] < 255) { hasTransparency = true; break }
  }

  if (format === 'png') {
    return { blob: await canvasBlob(canvas, 'image/png'), width: canvasWidth, height: canvasHeight, hasTransparency }
  }
  for (const quality of [0.98, 0.96, 0.93, 0.9, 0.86, 0.8]) {
    const blob = await canvasBlob(canvas, 'image/webp', quality)
    if (blob.size <= 512 * 1024) {
      return { blob, width: canvasWidth, height: canvasHeight, hasTransparency }
    }
  }
  throw new Error('This artwork cannot fit Telegram’s 512 KB static-sticker limit as WebP.')
}

export function sampleArtworkFile(): File {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="body" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#7dd3fc"/>
      <stop offset="1" stop-color="#2563eb"/>
    </linearGradient>
  </defs>
  <circle cx="256" cy="256" r="190" fill="url(#body)"/>
  <circle cx="190" cy="225" r="34" fill="#ffffff"/>
  <circle cx="322" cy="225" r="34" fill="#ffffff"/>
  <circle cx="198" cy="232" r="15" fill="#172554"/>
  <circle cx="330" cy="232" r="15" fill="#172554"/>
  <path d="M165 330 Q256 405 347 330" fill="none" stroke="#ffffff" stroke-width="28" stroke-linecap="round"/>
  <path d="M112 132 L160 62 L205 128 Z" fill="#fbbf24"/>
  <path d="M307 128 L352 62 L400 132 Z" fill="#fbbf24"/>
</svg>`
  return new File([svg], 'stickerforge-sample.svg', { type: 'image/svg+xml' })
}
