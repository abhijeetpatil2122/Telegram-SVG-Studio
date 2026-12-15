# Telegram Sticker Studio

A Telegram Mini App that converts PNG/JPEG artwork into a static WebP export, an optimized motionless TGS loop, and editable SVG source.

## How the conversion works

1. The server traces raster artwork to SVG paths with VTracer.
2. It tries a short sequence of automatic tracing profiles, applying curve simplification, colour limits, speckle filtering and coordinate precision.
3. SVG geometry is converted to native Lottie shape paths. Adjacent paths are grouped only when their colour and fill rule match, preserving paint order.
4. The generated TGS document is validated, gzip-compressed, and accepted only when it fits Telegram's 64 KB file limit.
5. The app previews the actual TGS file, while SVG and WebP previews use the same normalized aspect ratio and transparent background treatment. WebP is rasterized with supersampling before final encoding.

## Telegram sticker formats

- **TGS** — gzipped Lottie JSON, 512×512 canvas, 60 FPS, maximum 3 seconds and 64 KB. Current exports are motionless loops.
- **WebP** — static raster sticker with transparency, maximum 512 KB, with one side exactly 512 px.
- **SVG** — editable vector source, not an accepted Telegram sticker upload format.

Input images may be PNG or JPEG and are limited to 4 MB. TGS is vector-based and is not a pixel-perfect format; the app will automatically simplify detail and colour when necessary. Photos, gradients, JPEG artefacts, tiny lettering and noisy textures may still exceed the TGS budget. For those images, prefer static WebP.

## Bodymovin-TG and Lottie

Telegram's [Bodymovin-TG extension](https://github.com/TelegramMessenger/bodymovin-extension) is an After Effects export extension for authored animations, not a raster-to-vector conversion library. The app uses VTracer for raster tracing and a constrained Lottie shape exporter for TGS packaging.

Lottie fill rules distinguish non-zero fills from even-odd fills, the latter allowing compound paths to represent holes. The exporter retains the SVG fill rule when one is specified.

## Telegram Mini App

The interface reads Telegram theme parameters and safe-area insets, uses native file download support where available, and provides an in-app bottom sheet describing format requirements and image-preparation tips.

## Development

```sh
npm install
npm run typecheck
npm run build
```
