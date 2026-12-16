# StickerForge — Telegram Sticker & Emoji Studio

StickerForge is a Telegram Mini App for turning artwork into Telegram-ready stickers and custom emoji without Adobe Illustrator, After Effects or the Bodymovin-TG plugin.

This is Muse's separate-branch version of the original Telegram SVG Studio project. It rebuilds the product around native Telegram behaviour, motion presets, custom-emoji sizing, stronger SVG support and direct pack publishing. Flat-colour artwork is traced from its exact sub-pixel ink contours; gradients and detailed art use VTracer.

## What it creates

- **Animated TGS** — gzipped Lottie, 512 × 512, 60 FPS, looping, validated at or below Telegram's 64 KB limit.
- **Static WebP** — one side exactly 512 px for stickers, exactly 100 × 100 px for custom emoji.
- **Static PNG** — transparent raster copy at the same Telegram size.
- **Editable SVG** — the traced or normalized vector source.

Inputs:

- PNG
- SVG
- SVG-based XML

Other file types are rejected with an error. Outputs are TGS, WebP, PNG and a Telegram-ready 512 x 512 path-only SVG.

Source files may be up to 10 MB. Raster artwork is prepared in the browser (huge images downscaled, small icons upscaled for smoother tracing) so the tracing upload stays under 4 MB.

## Features

- Sticker and custom-emoji modes.
- Auto, Detail, Balanced and Compact tracing quality.
- Still, Bounce, Pulse, Wiggle and Float TGS motion presets.
- Padding control.
- Optional edge-connected background removal with tolerance and feathering.
- Transparent-margin trimming.
- TGS, WebP, PNG and SVG previews.
- Checker, dark, light and chat preview backgrounds.
- Emoji-scale checks at 64, 40 and 24 px.
- Direct downloads in a browser and Telegram `downloadFile` inside the Mini App.
- Direct creation of regular sticker and custom-emoji packs through the Telegram Bot API.
- Add-to-existing-pack support for packs created by the same bot.
- Associated emoji, keywords and adaptive/repainting custom-emoji option.
- Telegram theme, safe areas, BackButton, MainButton/BottomButton, haptics and closing confirmation.
- Sample artwork and remembered device settings.

## How conversion works

### Raster artwork

1. The browser decodes and downscales the image to at most 2048 px.
2. If enabled, only background colours connected to the image edges are flood-filled away. This avoids deleting matching colours inside the subject.
3. Transparent margins are trimmed.
4. Static WebP/PNG exports are rendered from the prepared pixels.
5. The prepared PNG is sent to `/api/vectorize`.
6. Flat-colour artwork (icons, logos, emoji, including semi-transparent fills) is traced from exact sub-pixel ink contours first, so straight edges stay straight and corners stay sharp. Other artwork uses VTracer protected-palette, watershed/cutout and colour-cluster profiles from detailed to compact, with gentler curve simplification and sharper corner thresholds.
7. Each candidate SVG is converted to Telegram-safe Lottie shapes and gzipped.
8. The first valid TGS under 64 KB wins. If none fits, the static and SVG outputs remain available.

PNG → SVG → TGS is a **vector reconstruction**, not a lossless copy of the original pixels. It works best with transparent, flat-colour, bold artwork: icons, logos, emoji-style illustrations and clean character art. Photographs, hair, fabric texture, soft shadows, glows and heavy gradients usually look better as static WebP.

### SVG artwork

The importer flattens groups and transforms and supports, among other things:

- paths and basic shapes;
- compound paths and fill rules;
- inherited paint and opacity;
- inline styles and basic CSS class/id/tag selectors;
- internal `<use>` and `<symbol>` references;
- strokes, caps, joins, miter limits and dashes;
- solid fills and linear/radial gradients;
- common colour formats and named colours.

SVGs containing text, embedded images, clips, masks, filters or patterns are rendered by the browser at 1024 px and then traced, instead of being rejected, so design-tool exports still convert. External references are never fetched.

### Motion

Motion is applied as simple Lottie layer-transform animation, which Telegram's rlottie player supports reliably. The exporter reserves extra padding for animated presets so the artwork stays inside the 512 × 512 canvas.

## Direct Telegram publishing

Publishing is optional. Downloads work without a bot token.

To enable pack creation:

1. Create or choose a bot with [@BotFather](https://t.me/BotFather).
2. Configure the Mini App URL for that bot.
3. In Vercel, add this environment variable to Production and Preview:

   ```text
   TELEGRAM_BOT_TOKEN=<token from BotFather>
   ```

4. Redeploy.
5. Open the Mini App inside Telegram and start the bot once before publishing.

Never paste the bot token into chat or commit it to Git.

The server validates Telegram `initData` with the official HMAC-SHA256 WebApp algorithm before calling:

- `uploadStickerFile`
- `createNewStickerSet`
- `addStickerToSet`

Pack short names are completed with Telegram's required `_by_<bot_username>` suffix. A bot can only edit packs it created. Custom-emoji use requires Telegram Premium, and adaptive/repainting emoji are intended for simple monochrome icons.

## Downloads and Vercel Blob

Inside Telegram, downloads use Telegram's native `downloadFile`, which needs a public HTTPS URL. When a user taps download, StickerForge validates the file and stores it briefly in Vercel Blob:

```text
BLOB_READ_WRITE_TOKEN=<provided by Vercel Blob>
```

The existing Vercel project already has this variable. Browser downloads use a local Blob URL and do not upload anything.

## Development

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev
```

Vite serves the frontend. The serverless API routes are designed for Vercel; use `vercel dev` if you need the full local API stack.

Checks:

```bash
npm run typecheck
npm test
npm run build
# or all three
npm run check
```

## Architecture

```text
src/
  App.tsx       Mini App UI and publishing flow
  image.ts      Browser image preparation and static exports
  telegram.ts   Typed Telegram WebApp wrapper
  styles.css    Telegram-theme-aware interface
api/
  vectorize.ts  Raster tracing and SVG normalization
  publish.ts    Bot API pack publishing
  config.ts     Public capability/config endpoint
  export.ts     Validated temporary download hosting
  download.ts   Attachment download proxy
  lib/
    sticker.ts  SVG shapes -> Telegram TGS/Lottie exporter and validator
    telegram.ts initData validation and Bot API helpers
tests/
  sticker.test.ts
  telegram.test.ts
```

## Telegram limits used

- TGS: 512 × 512, 60 FPS, maximum 3 seconds, looping, maximum 64 KB.
- Static sticker: PNG/WebP, one side exactly 512 px, other side at most 512 px.
- Static custom emoji: exactly 100 × 100 px.
- Animated custom emoji artwork is still authored on a 512 × 512 TGS canvas and scaled down by Telegram.

## Deployment

The Vercel project is linked to this repository. Muse's version lives on:

```text
muse/sticker-studio-v2
```

Pushing that branch creates a Vercel Preview deployment. Production remains on `main` until the branch is deliberately merged/promoted.

Deployment protection must stay disabled for Telegram WebView testing; otherwise Telegram opens a Vercel login page instead of the Mini App.


## Hero animation

The Create screen hero plays `public/assets/hero-animation.tgs`. Replace that
file with any valid Telegram TGS (512 x 512, 60 FPS, looped, under 64 KB) and
it is used automatically. Until the file exists, a bundled placeholder
animation is shown.
