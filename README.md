# Telegram Sticker Studio

A Telegram Mini App that prepares three outputs from PNG/JPEG artwork or an SVG document (including SVG saved with an .xml extension): a TGS vector sticker when it fits Telegram's limit, a source-faithful static WebP, and editable SVG source.

## Raster conversion

1. **Static WebP:** rendered from the original pixels, independently of vector tracing. Source transparency is preserved; quality is reduced only as needed to stay within Telegram's 512 KB static-sticker limit.
2. **PNG alpha:** transparent PNGs are decoded as RGBA. A one-pixel transparent frame is added around a copy of the pixels before tracing; original pixel values are not modified. This ensures VTracer sees a fully transparent margin even when the original transparency is mostly interior.
3. **Emoji/detail palette:** for bounded, flat-colour PNG artwork, the app builds a fixed palette from observed source colours. It keeps dominant fills and adds rare inks found on high-contrast cross-sections (including very thin marks such as punctuation and eyes), instead of relying only on automatic palette allocation.
4. **Tracing profiles:** VTracer 1.0.0 tries fixed-palette watershed/cutout and colour-cluster/cutout profiles for suitable icons, then the standard detailed-to-compact profiles. The first valid TGS under the 64 KB limit is returned. If no profile fits, the SVG and WebP outputs remain available; the converter does not erase colour groups solely to force a TGS under the limit.

The extra palette pass is limited to icon-sized, bounded-palette PNGs so it does not add a heavy per-pixel scan to large illustrations. VTracer is best suited to logos, emojis and flat-colour artwork. Photos, noisy art and tiny complex lettering are usually better as static WebP.

## SVG and XML input

SVG files and XML files whose root element is an SVG element are accepted. Arbitrary XML documents are not accepted as artwork.

The server uses the lightweight svg-parser library to read the XML tree and svgpath to apply nested group transforms to path geometry. Common vector shapes (circles, ellipses, rectangles, polygons, polylines and paths) are converted to path data. Inline fill styles and inherited group fills are resolved. Hex, RGB and a common set of named solid colours are normalized to hexadecimal colours before TGS packaging.

Current SVG-to-TGS limitations are explicit:

- Supported: self-contained SVG/XML, groups, common filled geometry, nested transforms, inline fill styles and solid colours.
- Not yet supported: strokes, text (convert text to paths), embedded images, gradients, patterns, clipping paths, masks, filters, partial opacity, CSS classes and external use references.
- Unsupported effects or drawing features are rejected with a specific message rather than silently omitted or flattened into a misleading output.

A full SVG-to-Lottie converter such as svg2lottie (Rust) remains a possible next-stage upgrade for broader SVG fidelity, including more stroke and gradient support. It is not included in this Node/Vercel runtime: adding it requires a deliberate Rust/WASM build and tests against Telegram's rlottie renderer.

## Telegram sticker formats

- **TGS:** gzip-compressed Lottie, 512×512 canvas, 60 FPS, maximum 3 seconds and 64 KB. Current outputs are still loops.
- **Static WebP:** 512 KB maximum, 512×512 canvas with one side exactly 512 px, and transparency required.
- **SVG/XML:** editable vector source, not a Telegram sticker upload format.

The app presents TGS, WebP and SVG in one preview surface with a single-row format selector and a separate downloads group. Telegram theme parameters drive the surface, text, hint, accent, separator and button colours. Inter is bundled locally as a variable font.

## Development

Install dependencies with npm install, then run npm run typecheck and npm run build.
