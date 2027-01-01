# StickerForge — Preset TGS Sticker Studio (v8.14.14)

StickerForge is a Telegram-only Mini App (@TgsForgeBot) built around
**preset animated TGS templates**: pick a pre-made animation, drop in your
text or logo, customise font (including uploading your own font), colours,
gradient, outline, size, position, rotation, animation mode and speed, then
send the finished TGS sticker straight to your chat with the bot.

Preset templates and generators live server-side (`api/preset.ts` + `api/_assets/`), never in the client bundle; `/api/preset` builds previews/exports only for authenticated Telegram (or dev-key) requests. Presets are authored in code there as
Lottie generators with a designated editable slot layer; text is converted
to real glyph outlines with opentype.js and injected into that slot. Adding
a new preset means adding one generator with its slot area — see that file.

Also included: PNG to SVG tracing, SVG to TGS conversion, SVG tools,
Inventory, themes and profile. The app only opens inside Telegram; outside
Telegram it shows a gate screen, and `/api/vectorize` + send-to-chat require
valid Telegram launch data when the bot token is configured. (The gate
stops use of the app; like any web app, the JS bundle itself is still
fetchable by a determined person.)

Browse separation: All | Free | Paid tabs, category menu and pagination;
paid presets carry the Telegram Stars badge and are locked per
creation: preview with your branding is free (watermarked until paid),
Make/Send/Download unlock after a one-time Stars payment for that
exact design (changing the design is a new creation). The owner
creates free by default; the admin page has a "Free creation for me"
toggle — turn it off to pay the real Stars price like a user and test
payments (refund from Recent payments). Price/paid edits apply live:
the catalog re-fetches every 15s and on focus, server reads uncached.

Owner admin (v8.14.0): set `ADMIN_TELEGRAM_IDS` in Vercel to the owner's
numeric Telegram user ID (comma-separated for more than one). That user —
server-verified from Mini App initData, everyone else gets 403 and no
admin row — sees Profile → Settings → Admin page: toggle each animation
Free/Paid, set its Stars price, view sales / Stars / unlocks bars /
recent payments, and refund a payment. Pricing overrides are JSON in
the existing Vercel Blob store; each Stars order is an append-only Blob
record (`stickerforge/orders/…`, unguessable path) and stats aggregate
paid orders. Payments use the official Stars flow: server
`createInvoiceLink` (XTR, empty provider token) → Mini App
`openInvoice` → bot `pre_checkout_query` answered within 10 seconds →
`successful_payment` recorded exactly once by charge id → signed
unlock token bound to user + preset + exact creation hash; export and
send re-verify the paid order server-side (dev key cannot unlock).
Payment only unlocks: the Mini App shows a success notice and the user
taps Create themselves (nothing is created or saved to Inventory in
the background; the bot also sends a payment confirmation naming the
preset). One payment is one creation: the first export stamps the
order, and re-export/token re-issue stop after a 15-minute grace
window. Transaction history is kept indefinitely as append-only Blob
order records and listed in admin 20 per page, with icon refunds per
row plus a manual refund by Telegram transaction/charge id.
Bot commands: /start, /create, /help, /terms, /support, /paysupport.
After deploying, run bot setup once (`POST /api/bot?action=setup`) so
the webhook allows `pre_checkout_query` updates.

## Settings

The app always runs in normal mode, and autoplay previews are off by
default. Profile → Settings toggles Autoplay previews; it persists in
Telegram CloudStorage (localStorage mirror/fallback).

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

## Bot (@TgsForgeBot) and Send to chat

The bot is **Sticker Forge** (`@TgsForgeBot`). It has one job: `/start`
(or any message) replies with a welcome and an **Open StickerForge**
Mini App button, and results made in the Mini App can be sent straight
to the user's chat with it (**Send to chat** is the primary result
button inside Telegram; download is the small icon beside it).

Endpoints:

- `POST /api/bot` — Telegram webhook. Validates the
  `X-Telegram-Bot-Api-Secret-Token` header when
  `TELEGRAM_WEBHOOK_SECRET` is set. `GET /api/bot` reports whether the
  bot is configured (never the token).
- `POST /api/bot?action=send` — `{ initData, filename, dataBase64 | blobUrl }`.
  `initData` is HMAC-validated with the bot token and the sticker is
  sent to the user id inside it via `sendSticker` (WebM/TGS/WebP),
  falling back to `sendDocument` if Telegram rejects it as a sticker.
- `GET /api/config` — includes `botUsername` (default `TgsForgeBot`),
  `sendConfigured` and `miniAppUrl`.

Setup (once):

1. In Vercel (Production + Preview) add `TELEGRAM_BOT_TOKEN` from
   BotFather — never commit it or paste it in chat. Optionally set
   `TELEGRAM_BOT_USERNAME=TgsForgeBot`, `MINIAPP_URL` and
   `TELEGRAM_WEBHOOK_SECRET`.
2. Redeploy, then register the webhook and menu button with the Bot API
   (replace the placeholders; run from anywhere with curl):

   ```bash
   curl "https://api.telegram.org/bot<TOKEN>/setWebhook" \
     -d "url=https://telegram-svg-studio.vercel.app/api/bot" \
     -d "secret_token=<TELEGRAM_WEBHOOK_SECRET>"
   curl "https://api.telegram.org/bot<TOKEN>/setChatMenuButton" \
     -d 'menu_button={"type":"web_app","text":"Open StickerForge","web_app":{"url":"https://telegram-svg-studio.vercel.app"}}'
   ```

3. Open `@TgsForgeBot`, send `/start`, and open the Mini App from the
   button. Make a sticker and tap **Send to chat**.

Animated text/template output is a real-effect 3s WebM video sticker
(512×512, emoji 100×100, seamless loop) recorded in the browser;
TGS/WebP/PNG/SVG remain secondary downloads.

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


## Per-user local storage

Favourites, download count, theme, recent colours and the settings
mirror are scoped by Telegram user id in localStorage (v8.14.5), like
Inventory before them — a second account in the same WebView starts
with its own values. Legacy global values are claimed by the first
real account that opens the updated app, so open your main account
once before testing a second account on the same device.
