# Telegram Sticker Studio

A Telegram Mini App that prepares three outputs from PNG/JPEG artwork or an SVG document (including SVG saved with an .xml extension): a TGS vector sticker when it fits Telegram's limit, a source-faithful static WebP, and an editable SVG source.

## Raster conversion

1. **Static WebP:** rendered from the original pixels, independent from vector tracing. Source transparency is preserved; quality is reduced only as needed to stay within Telegram's 512 KB static sticker limit.
2. **PNG decoding:** transparent PNGs are decoded as RGBA. A one-pixel transparent frame is added around a copy of the pixels before tracing; original pixel values are not modified. This makes VTracer's transparency-key detection robust for images whose transparent area is mostly interior rather than around the edge.
3. **Emoji/detail palette:** for bounded, flat-colour PNG artwork, the app builds a fixed palette from observed source colours. It starts with the dominant fills and adds rare inks found on high-contrast cross-sections (such as punctuation and eyes). This avoids relying only on VTracer AutoQuantize's thin-ink support threshold.
4. **Tracing profiles:** VTracer 1.0.0 tries palette-protected watershed/cutout and colour-cluster/cutout paths for suitable PNGs, then the regular detailed-to-compact profiles. The first valid TGS under the 64 KB limit is returned. If no profile fits, the vector SVG and WebP remain available; it does not remove colour layers just to squeeze a damaged TGS under the limit.

VTracer's fixed palette is deliberately bounded to avoid quantizing photographs and complex illustrations into a coarse set of flat colours. It is best suited to icons, emojis, logos and flat illustrations. Photos, noisy art and tiny complex lettering are usually better as static WebP.

## SVG and XML input

SVG files and XML files whose root element is an SVG element are accepted. XML is treated as SVG only after the root document is validated; arbitrary XML is not accepted as artwork.

The server uses @amandaghassaei/flat-svg to flatten nested groups, apply transforms, resolve common style inheritance and convert circles, ellipses, rectangles, lines, polygons, polylines and paths into absolute path geometry. It then packages supported paths into Lottie/TGS.

Current SVG-to-TGS limitations are intentional and explicit:

- Supported: self-contained SVG/XML, groups, common geometry, transforms, and hex/RGB/named solid colours.
- Not yet supported: strokes, text (convert text to paths), embedded images, gradients, patterns, clipping paths, masks, filters, partial opacity and external use references.
- Inputs using unsupported features are rejected with a specific message rather than silently omitted or converted incorrectly.

svg2lottie (Rust) is a promising next-stage option for wider SVG fidelity; its documented support includes strokes, gradients and static vector transforms. It is not yet part of this Node/Vercel runtime because it requires a deliberate Rust/WASM build and Telegram rlottie compatibility testing. We keep the current exporter small and verifiable rather than adding an untested conversion binary.

## Telegram sticker formats

- **TGS:** gzip-compressed Lottie, 512×512 canvas, 60 FPS, maximum 3 seconds and 64 KB. Current outputs are still loops.
- **Static WebP:** 512 KB maximum, 512×512 canvas with one side exactly 512 px, transparent layer required.
- **SVG/XML:** editable vector source, not a Telegram sticker upload format.

The app presents TGS, WebP and SVG in one preview surface with a single-row format selector and a separate download group. Telegram theme parameters drive the surface, text, hint, accent, separator and button colours. Inter is bundled locally as a variable font.

## Development

Install dependencies with npm install, then run npm run typecheck and npm run build.
