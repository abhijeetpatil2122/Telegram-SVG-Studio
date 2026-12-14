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
