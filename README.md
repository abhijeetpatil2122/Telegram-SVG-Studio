# Telegram Sticker Studio

A Telegram Mini App that converts PNG/JPEG artwork into a static WebP export and a motionless TGS vector sticker.

## Conversion pipeline

- VTracer 1.0.0-alpha.4 traces the raster source into SVG paths.
- The TGS exporter maps supported SVG path geometry into native Lottie shape paths, including cubic/quadratic curves and elliptical arcs.
- TGS JSON is marked as a TGS document, gzip-compressed, and checked against core Telegram sticker constraints before it is returned.
- The UI previews the actual exported TGS file using the TGS player, not the intermediate SVG.
- Static WebP is rendered from the same cleaned SVG geometry as TGS, so the static and animated-format previews use matching artwork and transparent background handling.

## Telegram formats

- **TGS** — animated sticker container (our export is motionless); gzipped Lottie JSON, 512×512, 60 FPS, up to 3 seconds, under 64 KB.
- **WebP** — static sticker image. Telegram's sticker import documentation requires a transparent layer, a maximum file size of 512 KB, and one side at 512 px.
- **SVG** — editable vector source only. Telegram sticker import does not accept SVG.

An input PNG/JPEG without transparency remains opaque in the source-faithful WebP export. The app does not automatically erase an opaque background because naïve background removal can delete dark outlines and facial details.

## Bodymovin-TG

Telegram's `bodymovin-extension` is an After Effects extension for authoring and exporting TGS animations. It is not a PNG/JPEG vectorization library and cannot be used as a serverless raster-to-sticker converter directly. Our static artwork exporter instead generates a constrained Lottie shape document and validates it before packaging.

## Mini App

- Uses Telegram theme parameters and safe-area insets.
- Uses mobile-first, separate rounded surfaces and pill actions.
- Includes separate TGS, WebP and SVG preview modes.
- TGS preview is generated from the same bytes offered for download.

## Development

```sh
npm install
npm run typecheck
npm run build
```

The Vercel Node.js function at `api/vectorize.ts` performs raster tracing and TGS generation; `api/export.ts` hosts downloadable files.
