# Telegram Sticker Studio

A Telegram Mini App that converts PNG/JPEG artwork into an optimized, motionless TGS loop, a source-faithful static WebP export, and editable SVG source.

## Conversion pipeline

1. The app creates the static WebP directly from the original PNG/JPEG pixels, preserving any source transparency. It does not rasterize a traced SVG for the WebP export.
2. The server traces the image into SVG paths with VTracer.
3. It tries a short sequence of automatic tracing profiles, progressively adjusting curve simplification, colour limits, speckle filtering and coordinate precision.
4. SVG geometry is converted into native Lottie shape paths. Adjacent paths are grouped only when colour and fill rule match, preserving paint order and compound-path holes.
5. The generated TGS document is validated, gzip-compressed, and accepted only when it fits Telegram's 64 KB limit.
6. The preview uses the actual exported TGS bytes. If the artwork cannot fit TGS, the API still returns the best SVG trace and the app keeps the WebP and SVG downloads available.

## Telegram sticker formats

- **TGS** — gzipped Lottie JSON, 512×512 canvas, 60 FPS, maximum 3 seconds and 64 KB. Current exports are motionless loops.
- **WebP** — static raster export, maximum 512 KB, with one side exactly 512 px. Telegram requires transparency for a static sticker; an opaque source image remains opaque in the WebP export.
- **SVG** — editable vector source, not an accepted Telegram sticker upload format.

Input images may be PNG or JPEG and are limited to 4 MB. TGS is vector-based and is not a pixel-perfect format; the app automatically tries progressively more compact tracing profiles. Photos, gradients, JPEG artefacts, tiny lettering and noisy textures may still exceed the TGS budget. For those images, the original-pixel WebP is a sharper static image alternative. When the source has no alpha channel, add transparency before using WebP as a Telegram static sticker.

## Bodymovin-TG and Lottie

Telegram's [Bodymovin-TG extension](https://github.com/TelegramMessenger/bodymovin-extension) is an After Effects extension for authoring animations, not a raster-to-vector conversion library. The app uses VTracer for raster tracing and a constrained Lottie shape exporter for TGS packaging.

Lottie fill rules distinguish non-zero fills from even-odd fills, the latter allowing compound paths to represent holes. The exporter retains the SVG fill rule when one is specified.

## Telegram Mini App

The interface reads Telegram theme parameters and safe-area insets, uses Telegram's native download and BackButton APIs where available, and provides an in-app bottom sheet describing format requirements and image-preparation tips.

## Development

```sh
npm install
npm run typecheck
npm run build
```
