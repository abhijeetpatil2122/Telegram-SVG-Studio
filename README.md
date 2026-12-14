# Telegram SVG Studio

A focused PNG/JPEG-to-real-SVG workspace for Telegram sticker creators.

## Current scope

- Upload PNG or JPEG artwork.
- Trace it into actual SVG vector paths with VTracer (no embedded bitmap).
- Tune colour detail, curve fitting, speckle filtering and path precision.
- Compare the source and vector output.
- Download the SVG and inspect its path structure.

The SVG is a vector reconstruction, not a mathematically lossless conversion: raster pixels do not contain vector geometry. Fidelity controls balance visual similarity and output complexity.

## Stack

- React 19 + TypeScript + Vite 8
- VTracer WebAssembly engine (@visioncortex/vtracer)
- Vercel Node.js Function for conversion

## Development

Run npm install, then npm run dev.

## Deploy

Vercel serves the Vite app as static output and the api/vectorize.ts Node.js function handles conversion. No API keys or external services are required.


## High-detail tracing and Telegram output

The app uses the latest published Node/WASM package, `@visioncortex/vtracer` 1.0.0-alpha.4. The default illustration profile uses boundary-aware watershed segmentation, stacked regions, zero speckle filtering, maximum colour budget, and smooth curves to protect small marks.

The TGS exporter keeps cubic and quadratic SVG curves as native Lottie Bézier handles, supports SVG elliptical arcs, preserves path draw order, and does not silently increase polygon simplification to squeeze artwork under Telegram's size limit. If a detailed result exceeds Telegram's 64 KB TGS limit, conversion reports that limit rather than silently deleting detail.

### Settings

- **Artwork type:** Poster is for flat illustrations and sticker art; Photo is for photographs; Black & white is for monochrome artwork.
- **Curve style:** Smooth curves fit rounded edges; Polygon uses angular segments; Pixel follows raster boundaries more literally.
- **Tracing method:** Boundary-aware (watershed) separates regions along image boundaries; colour grouping merges similar colours into broader regions.
- **Region detail:** Higher values preserve smaller colour regions but increase geometry and output size.
- **Colour detail:** Higher precision distinguishes closer shades.
- **Maximum colours:** The palette budget. Higher values preserve more distinct fills but can increase TGS size.
- **Speckle filter:** Removes tiny isolated regions. Set to 0 when small eyes, highlights, or thin marks matter.
- **Path precision:** Decimal precision in traced SVG coordinates. Higher values retain more coordinate detail.
- **Remove solid background:** Removes a detected full-canvas background region. It cannot reliably separate a foreground outline that is physically merged with the same background colour.

### Telegram format note

SVG is an editable vector source, not a Telegram sticker upload format. Telegram sticker uploads use static PNG/WEBP, animated TGS, or VP9 WEBM video. Sending an SVG directly to a Telegram sticker bot that expects one of those formats will be rejected; convert it to TGS or WebP first.
