# Telegram Sticker Studio

A Telegram Mini App that prepares three independent outputs from PNG, JPEG or supported SVG artwork: a Telegram-ready TGS file when the vector geometry fits, a static WebP, and editable SVG source.

## Conversion pipeline

1. **Static WebP:** the browser renders the original source image to a maximum 512 px long edge, preserves alpha, and reduces quality only as needed to stay under 512 KB. The output is independent from vector tracing, so detailed art can still be exported as WebP when TGS is too large.
2. **PNG → SVG:** PNGs are decoded as RGBA. For transparent PNGs, a transparent one-pixel frame is added around a copy of the pixels before tracing. This reliably activates VTracer's alpha-keying path, whose detection samples only five horizontal rows; the original pixel data is not painted over or thresholded. Opaque JPEGs and PNGs use the encoded-image VTracer path.
3. **Raster → SVG:** VTracer 1.0.0 creates multicolour paths using the poster preset, stacked colour clustering, and progressively smaller profiles. The output keeps its original aspect ratio and viewBox.
4. **SVG → TGS:** SVG files can also be uploaded directly. For safety and predictable output, this route accepts only self-contained \`<svg>\`, \`<g>\` and filled \`<path>\` elements with solid hexadecimal fills and supported path commands. It rejects scripts, external resources, embedded images, text, gradients, filters, transforms, strokes and other SVG features that the exporter cannot represent.
5. **TGS packaging:** SVG path geometry is converted to native Lottie shape paths. Group-level fill and fill-rule inheritance are preserved, adjacent paths are grouped only when their paint attributes match, and only a verified full-canvas background rectangle is removed.
6. **Validation and preview:** the result is gzip-compressed and checked against Telegram's TGS constraints. The preview uses the exported TGS bytes. If a vector trace cannot fit under 64 KB, the app keeps the SVG and WebP exports available and explains why no TGS was made.

## Telegram sticker formats

- **TGS** — gzipped Lottie JSON, 512×512 canvas, up to 60 FPS, maximum 3 seconds and 64 KB. Current exports are motionless loops; the file uses vector geometry and a transparent canvas.
- **WebP** — static raster export, maximum 512 KB, with one side exactly 512 px. Telegram requires transparency for a static sticker. An opaque source remains opaque rather than having its background guessed or destroyed.
- **SVG** — editable vector source, not a Telegram sticker upload format. The direct SVG-to-TGS route is intentionally limited to simple path-based artwork.

Inputs are limited to 4 MB. Photos, gradients, JPEG artefacts, fine text and noisy textures may still exceed the TGS budget or lose detail in vector tracing. For those images, the source-faithful WebP is generally the better static result.

## Vectorization choices

VTracer is used for multicolour raster artwork because it creates colour SVG paths and supports stacked colour clustering. Potrace is better suited to monochrome/binary tracing and is not a direct replacement for the colour pipeline. Direct SVG input bypasses raster tracing entirely; the app packages its supported vector paths into Lottie instead of rasterizing and tracing the file a second time.

## Bodymovin-TG and Lottie

Telegram's [Bodymovin-TG extension](https://github.com/TelegramMessenger/bodymovin-extension) is an After Effects authoring extension, not a PNG/JPEG vectorizer. This app uses VTracer for raster-to-vector conversion and a constrained Lottie shape exporter for TGS packaging. Lottie fill rules distinguish non-zero fills from even-odd fills, the latter allowing compound paths to represent holes.

## Telegram Mini App

The interface follows Telegram theme parameters and safe-area insets, uses the native download and BackButton APIs where available, and presents TGS, WebP and SVG in separate preview and download sections.

## Development

\`\`\`sh
npm install
npm run typecheck
npm run build
\`\`\`
