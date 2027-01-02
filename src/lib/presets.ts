/* StickerForge preset metadata (client-safe).
   Template documents and generators live server-side in api/preset.ts
   so they are not in the public bundle; the client only knows names,
   categories, defaults and editor limits, and asks /api/preset
   (authenticated) to build preview/export documents. */


export type Pt = [number, number]
export type ShapePath = { v: Pt[]; i: Pt[]; o: Pt[]; c: boolean }
export type SlotGroup = {
  paths: ShapePath[]
  fill?: string
  fillOpacity?: number
  fillRule?: 1 | 2
  gradient?: { from: string; to: string; start: Pt; end: Pt }
  stroke?: string
  strokeWidth?: number
  strokeOpacity?: number
}
export type AnimMode = 'normal' | 'push'
export type PresetOptions = {
  accent: string
  /** Only Angry Duck has a real animation option ('push' = shake). */
  mode?: AnimMode
  /** Notebook: per-glyph groups for the pen-drawn second text. */
  secondaryGlyphs?: SlotGroup[]
  /** Cube: gradient face fill (accent -> gradientTo). */
  gradient?: boolean
  gradientTo?: string
}
export type PresetCategory = 'characters' | 'badges-gifts' | 'text-lettering' | 'adult'
export const PRESET_CATEGORIES: Array<{ id: PresetCategory; name: string; sub: string }> = [
  { id: 'characters', name: 'Characters', sub: 'Duck and Pepe holding your words' },
  { id: 'badges-gifts', name: 'Badges & Gifts', sub: 'Seals, notebooks, buttons and face cards' },
  { id: 'text-lettering', name: 'Text & Lettering', sub: 'Your words as the artwork' },
  { id: 'adult', name: '18+', sub: 'Adults-only animations' },
]
export type SlotType = 'logo' | 'text' | 'both'
export type PresetDef = {
  /** What the slot accepts: logo-only, text-only, or either (editor shows only relevant inputs). */
  slotType: SlotType
  id: string
  category: PresetCategory
  name: string
  sub: string
  defaultText: string
  defaultColour: string
  defaultAccent: string
  multiline: boolean
  /** Duck templates: matched to TGS Creator editor limits/controls. */
  defaultFontId?: string
  maxCharsPerLine?: number
  maxLines?: number
  textSwatches?: string[]
  accentSwatches?: string[]
  accentLabel?: string
  hideAccent?: boolean
  /** Slot content recoloured to the chosen/default colour (logo loses own colours). */
  monoSlot?: boolean
  /** Mono logo colour when it differs from the word colour
      (Peach Waistband: white band name, red slap-mark logo). */
  logoDefaultColour?: string
  logoSwatches?: string[]
  pushOption?: boolean
  /** Face Card: optional gentle float/pulse motion toggle. */
  motionOption?: boolean
  /** Editor label for the main text field. */
  textLabel?: string
  /** Editor hint under the text field (small-slot guidance). */
  textHint?: string
  /** Both-slot preset: mode the editor opens in (default words). */
  defaultContent?: 'text' | 'logo'
  /** Template preset: fixed fit, swatch colours, size slider only. */
  fixedFit?: boolean
  /** Both-slot template: user size/offset/tilt placement applies (per mode). */
  placement?: boolean
  /** 18+ blur: card + editor previews start blurred with an 18+
      badge; card tap lifts the blur and plays once, then re-blurs
      when playback stops; editor badge toggles. Set on every adult
      preset so future 18+ additions inherit it. */
  blurred?: boolean
  /** Paid preset (v8.12.0 UI separation): shown in the Paid tab
      with a Stars badge. Tagging only for now — creation is NOT
      locked yet; Stars payment/unlock lands later. */
  paid?: boolean
  /** Stars price shown on the badge. Code default; the owner admin
      panel can override paid/price per preset (Blob, v8.13.0). */
  priceStars?: number
  /** Slot content is tilted by this many degrees (notebook page). */
  slotRotation?: number
  /** Number-only slot (Bday candle): digits input, locked typeface. */
  numeric?: boolean
  /** Year slot (New Year Duck): year digits locked to the
      original style; editor font/colour/placement customise
      only the secondary (tummy) text. */
  lockedStyle?: boolean
  /** Logo mode fits this area instead of slot (Operator board logo
      sits lower/larger than the step lettering). */
  logoSlot?: { cx: number; cy: number; w: number; h: number }
  /** Second editable text (notebook pen line; Developer Saying part 2). */
  secondary?: { label: string; hint: string; defaultText: string; maxChars: number; slot: { cx: number; cy: number; w: number; h: number }
    multiline?: boolean; maxLines?: number; maxCharsPerLine?: number; placeholder?: string }
  /** Optional shirt branding slot (Developer Saying): keep the
      original shirt print, or replace it with a logo / short name. */
  shirt?: { slot: { cx: number; cy: number; w: number; h: number }; maxChars: number; defaultColour: string }
  slot: { cx: number; cy: number; w: number; h: number }
}


const duckTag: PresetDef = {
  id: 'duck-tag', category: 'characters', slotType: 'text', name: 'Duck Tag', sub: 'Duck holding a tag with your words',
  defaultText: 'HELLO!', defaultColour: '#000000', defaultAccent: '#ff0000', multiline: true,
  defaultFontId: 'russo-one', maxCharsPerLine: 15, maxLines: 3, fixedFit: true,
  textSwatches: ['#000000', '#ffffff', '#ff4d4d', '#2aabee', '#8d52c1', '#34c759'],
  accentSwatches: ['#ff0000', '#2aabee', '#8e5cf7', '#34c759', '#ff9f1c', '#ff5c9d'],
  accentLabel: 'Tag outline',
  // Tag text layer local space: fitted into an 80x30 box around origin,
  // then the layer transform below animates it onto the tag.
  slot: { cx: 0, cy: 0, w: 80, h: 30 }
}

const angryDuck: PresetDef = {
  id: 'angry-duck', category: 'characters', slotType: 'text', name: 'Angry Duck', sub: 'Your headline over the angry duck',
  defaultText: "I'm angry!", defaultColour: '#8d52c1', defaultAccent: '#8d52c1', multiline: false,
  defaultFontId: 'russo-one', maxCharsPerLine: 30, maxLines: 1, fixedFit: true, hideAccent: true, pushOption: true,
  textSwatches: ['#8d52c1', '#ffffff', '#ffd60a', '#ff4d4d', '#34c759', '#2aabee'],
  // Original title area: centred (272.607, 42.178), 450x60 box at 0.9 fit.
  slot: { cx: 272.607, cy: 42.178, w: 405, h: 54 }
}

const cubeText: PresetDef = {
  id: 'cube-text', category: 'text-lettering', slotType: 'both', name: 'Cube Words', sub: 'Your words or logo on a bouncing cube',
  defaultText: 'FORGE', defaultColour: '#ffffff', defaultAccent: '#3b87ff', multiline: true,
  defaultFontId: 'roboto', maxCharsPerLine: 30, maxLines: 5, fixedFit: true, placement: true,
  textSwatches: ['#ffffff', '#000000', '#ffd60a', '#ff4d4d', '#34c759', '#2aabee'],
  accentSwatches: ['#3b87ff', '#8e5cf7', '#ff5c9d', '#34c759', '#ff9f1c', '#16202b'],
  accentLabel: 'Cube colour',
  slot: { cx: 256, cy: 256, w: 280, h: 280 }
}

const giftNotebook: PresetDef = {
  id: 'gift-notebook', category: 'badges-gifts', slotType: 'text', name: 'Gift Notebook', sub: 'A note written inside a gift notebook',
  defaultText: 'Dear diary', defaultColour: '#1467a3', defaultAccent: '#1467a3', multiline: false,
  defaultFontId: 'caveat', maxCharsPerLine: 15, maxLines: 1, fixedFit: true,
  hideAccent: true, slotRotation: -17,
  textSwatches: ['#1467a3', '#000000', '#ff4d4d', '#8d52c1', '#34c759', '#ff9f1c'],
  secondary: {
    label: 'Pen line', hint: 'Drawn by the pen, letter by letter',
    defaultText: 'with love', maxChars: 15,
    slot: { cx: 250, cy: 295, w: 146, h: 73 },
  },
  slot: { cx: 240, cy: 190, w: 146, h: 80 }
}

const flexButton: PresetDef = {
  id: 'flex-button', category: 'badges-gifts', slotType: 'both', name: 'Flex Button', sub: 'Your logo or words on a springy button',
  defaultText: 'PRESS ME', defaultColour: '#ffffff', defaultAccent: '#ffffff', multiline: true,
  defaultFontId: 'inter', maxCharsPerLine: 15, maxLines: 3, fixedFit: true, placement: true,
  hideAccent: true,
  textSwatches: ['#ffffff', '#000000', '#ff4d4d', '#2aabee', '#8d52c1', '#34c759'],
  slot: { cx: 0, cy: 0, w: 165, h: 140 }
}


const verifiedBadge: PresetDef = {
  id: 'verified-badge', category: 'badges-gifts', slotType: 'both', name: 'Verified Badge', sub: 'Your logo or initials inside the seal',
  defaultText: '', defaultColour: '#ffffff', defaultAccent: '#2499ff', multiline: true,
  defaultFontId: 'inter', maxCharsPerLine: 12, maxLines: 2, fixedFit: true, placement: true, monoSlot: true,
  logoDefaultColour: '#ffffff',
  logoSwatches: ['#ffffff', '#000000', '#ffd60a', '#ff4d4d', '#34c759', '#2aabee'],
  textLabel: 'Initials / short name',
  textSwatches: ['#ffffff', '#000000', '#ffd60a', '#ff4d4d', '#34c759', '#2aabee'],
  accentSwatches: ['#2499ff', '#8e5cf7', '#34c759', '#f5a623', '#ff5c9d', '#16202b'],
  accentLabel: 'Badge colour',
  slot: { cx: 256, cy: 256, w: 220, h: 220 },
}


const pepeBanner: PresetDef = {
  id: 'pepe-banner', category: 'characters', slotType: 'both', name: 'Pepe Banner', sub: 'Pepe holding a banner with your name or logo',
  defaultText: '', defaultColour: '#000000', defaultAccent: '#eae2a7', multiline: true,
  defaultFontId: 'luckiest-guy', maxCharsPerLine: 16, maxLines: 3, fixedFit: true, placement: true, monoSlot: true,
  logoDefaultColour: '#000000',
  logoSwatches: ['#000000', '#ffffff', '#ff4d4d', '#2aabee', '#8d52c1', '#1e7a46'],
  textLabel: 'Name on the banner',
  textSwatches: ['#000000', '#ffffff', '#ff4d4d', '#2aabee', '#8d52c1', '#1e7a46'],
  accentSwatches: ['#eae2a7', '#ffffff', '#ffd60a', '#ffb3c7', '#a7e8bd', '#a8d8ff'],
  accentLabel: 'Banner colour',
  // Banner rect in layer-3 local space: centre (262.5, 88.6),
  // 497x154; slot is the safe inner area the original name occupied.
  slot: { cx: 262.5, cy: 88.6, w: 440, h: 118 },
}

const helloDuck: PresetDef = {
  id: 'hello-duck', category: 'characters', slotType: 'text', name: 'Hello Duck', sub: 'Duck writing your words on paper',
  defaultText: '', defaultColour: '#3a4772', defaultAccent: '#3a4772', multiline: true,
  defaultFontId: 'caveat', maxCharsPerLine: 16, maxLines: 2, fixedFit: true, placement: true, hideAccent: true,
  textLabel: 'Words on the paper',
  textSwatches: ['#3a4772', '#000000', '#ff4d4d', '#2aabee', '#8d52c1', '#34c759'],
  // Handwritten "hello" bounds in its parent (NULL CONTROL) space:
  // x-4..185, y16..107 settled; slot is that area, content inherits
  // the paper flip/fade from the parent.
  slot: { cx: 91, cy: 62, w: 190, h: 95 },
}

const announcementDuck: PresetDef = {
  id: 'announcement-duck', category: 'characters', slotType: 'both', name: 'Announcement Duck', sub: 'Your logo or name on the podium emblem',
  defaultText: '', defaultColour: '#fdb563', defaultAccent: '#fdb563', multiline: true,
  defaultFontId: 'anton', maxCharsPerLine: 8, maxLines: 2, fixedFit: true, placement: true, hideAccent: true, monoSlot: true,
  textLabel: 'Name on the podium',
  textSwatches: ['#fdb563', '#ffffff', '#ffd60a', '#000000', '#2aabee', '#ff4d4d'],
  // Podium emblem circle (ind 2 Group 3) centre world ~(250,387),
  // diameter 121; slot is that circle's inner area in the plane
  // layer's (ind 1, scale 97%) local space.
  slot: { cx: -5.5, cy: 127.4, w: 104, h: 104 },
}

const pressDuck: PresetDef = {
  id: 'press-duck', category: 'characters', slotType: 'both', name: 'Press Duck', sub: 'Your logo or name on the press backdrop',
  defaultText: '', defaultColour: '#ffffff', defaultAccent: '#ffffff', multiline: true,
  defaultFontId: 'anton', maxCharsPerLine: 7, maxLines: 2, fixedFit: true, placement: true, hideAccent: true, monoSlot: true,
  logoDefaultColour: '#ffffff',
  logoSwatches: ['#ffffff', '#ffd60a', '#000000', '#fdb563', '#ff5c9d', '#34c759'],
  textLabel: 'Name on the backdrop',
  textHint: 'Repeated across the backdrop like a press wall — a short name reads best.',
  textSwatches: ['#ffffff', '#ffd60a', '#000000', '#fdb563', '#ff5c9d', '#34c759'],
  // One backdrop tile: the original paper-plane pattern is a 4x3
  // grid of 77x63 planes; the slot is fitted into one tile and
  // repeated at every plane centre.
  slot: { cx: 0, cy: 0, w: 80, h: 64 },
}

const storeDuck: PresetDef = {
  id: 'store-duck', category: 'characters', slotType: 'both', name: 'Store Duck', sub: 'Your logo or name on the shop sign',
  defaultText: '', defaultColour: '#ffffff', defaultAccent: '#ffffff', multiline: true,
  defaultFontId: 'fredoka', maxCharsPerLine: 10, maxLines: 2, fixedFit: true, placement: true, hideAccent: true, monoSlot: true,
  logoDefaultColour: '#ffffff',
  logoSwatches: ['#ffffff', '#ffd60a', '#000000', '#fdb563', '#ff5c9d', '#34c759'],
  textLabel: 'Name on the sign',
  textSwatches: ['#ffffff', '#ffd60a', '#000000', '#fdb563', '#ff5c9d', '#34c759'],
  // Settled "APPS" lettering (frame 89-195 values, incl. 7px stroke):
  // x-85.8..96.9, y-231.3..-159.8 — slot is exactly that area so
  // name/logo auto-aligns centre/baseline/size like APPS by default.
  slot: { cx: 5.5, cy: -195.6, w: 183, h: 72 },
}

const faceCard: PresetDef = {
  id: 'face-card', category: 'badges-gifts', slotType: 'logo', name: 'Face Card', sub: 'Your logo in the round face card',
  defaultText: '', defaultColour: '#000000', defaultAccent: '#ffffff', multiline: false,
  fixedFit: true, hideAccent: true, motionOption: true,
  // White circle card centre ~(257,249), diameter ~483; logo fitted
  // to the full diameter and clipped by the original circle matte.
  slot: { cx: 257, cy: 249, w: 483, h: 483 },
}

const flag: PresetDef = {
  id: 'flag', category: 'badges-gifts', slotType: 'both', paid: true, priceStars: 50, name: 'Flag', sub: 'Your logo or name waving on a flag',
  defaultText: '', defaultColour: '#ffffff', defaultAccent: '#ffffff', multiline: true,
  defaultFontId: 'inter', maxCharsPerLine: 16, maxLines: 2, fixedFit: true, placement: true, hideAccent: true,
  textLabel: 'Name on the flag',
  textSwatches: ['#ffffff', '#000000', '#ffd60a', '#ff4d4d', '#34c759', '#2aabee'],
  // TG logo measured vertex-bounds centre in comp-local space
  // (bounds x43..437 y80..403); layer wave scale ~65% lands it at
  // ~(241,248) world, ~255x210.
  slot: { cx: 240, cy: 242, w: 393, h: 324 },
}

const afterDark: PresetDef = {
  // Display name Club Dancer; id stays 'after-dark' so favourites
  // and inventory entries saved under it keep working.
  id: 'after-dark', category: 'adult', slotType: 'both', paid: true, priceStars: 50, name: 'Club Dancer', sub: 'Your logo or short name on the club animation',
  defaultText: '', defaultColour: '#ffffff', defaultAccent: '#000000', multiline: true,
  // The slot is tiny in world space (486x440 comp at ~11% layer
  // scale = ~54x50px on the 512 canvas), so words are capped hard
  // — 2 lines x 5 chars in tall/condensed Anton keeps cap height
  // ~14px+ world at full fit, still readable as a sticker.
  defaultFontId: 'anton', maxCharsPerLine: 5, maxLines: 2,
  fixedFit: true, placement: true, hideAccent: true, blurred: true,
  textLabel: 'Short name', defaultContent: 'logo',
  textHint: 'Small spot — a short name reads best: up to 5 characters a line, 2 lines max. Leave empty to keep the placeholder.',
  textSwatches: ['#ffffff', '#000000', '#ff5c9d', '#ffd60a', '#2aabee', '#ff4d4d'],
  // Replace Logo comp space: original logo bounds centre/size.
  slot: { cx: 251.2, cy: 256.4, w: 486, h: 440 },
}

const developerSaying: PresetDef = {
  id: 'developer-saying', category: 'characters', slotType: 'text', name: 'Developer Saying', sub: 'Your two-part saying, optional shirt branding',
  defaultText: '', defaultColour: '#0071bc', defaultAccent: '#0071bc', multiline: true,
  defaultFontId: 'anton', maxCharsPerLine: 14, maxLines: 4, fixedFit: true, placement: true, hideAccent: true,
  textLabel: 'Saying — part 1',
  textHint: 'Leave empty to keep “IT’S NOT A BUG”. Part 2 below replaces “FEATURE”.',
  textSwatches: ['#0071bc', '#000000', '#ff4d4d', '#8d52c1', '#34c759', '#ff9f1c'],
  // Part 1 lettering bounds x34..274 y67..229 (incl. white halo);
  // slot is that area, content pops/shrinks on the original timing.
  slot: { cx: 150, cy: 148, w: 262, h: 178 },
  secondary: {
    label: 'Saying — part 2', hint: 'Leave empty to keep “FEATURE”',
    defaultText: '', maxChars: 44, multiline: true, maxLines: 3, maxCharsPerLine: 14,
    placeholder: 'e.g. FEATURE',
    // FEATURE bounds x14..274 y129..207 (incl. halo, layer offset applied).
    slot: { cx: 148, cy: 168, w: 262, h: 124 },
  },
  shirt: {
    // "{FIX}" print bounds x340..454 y389..456 on the hoodie;
    // content is parented to the body so it rides the sway.
    slot: { cx: 397, cy: 422, w: 110, h: 62 },
    maxChars: 8, defaultColour: '#ff57bb',
  },
}

const bdayDuck: PresetDef = {
  // v8.11.1: candle number only — no logo, no words. Digits are set
  // in the original "40" style (blue fill, white outline + halo).
  id: 'bday-duck', category: 'characters', slotType: 'text', name: 'Bday Duck', sub: 'Change the candle number on the birthday cake',
  defaultText: '', defaultColour: '#0090ce', defaultAccent: '#0090ce', multiline: false,
  defaultFontId: 'fredoka', maxCharsPerLine: 3, maxLines: 1, fixedFit: true, hideAccent: true, numeric: true,
  textLabel: 'Candle number',
  textHint: 'Up to 3 digits, in the same candle style as the original 40.',
  textSwatches: ['#0090ce', '#ffffff', '#ff5c9d', '#ffd60a', '#8d52c1', '#34c759'],
  // "40" front bounds in ind 18 local space: x-134.8..114.5,
  // y87.9..227 (parent cake scale 75%).
  slot: { cx: -10, cy: 157, w: 236, h: 132 },
}

const flyingDuck: PresetDef = {
  id: 'flying-duck', category: 'characters', slotType: 'both', name: 'Flying Duck', sub: 'Your logo or name on the flying cape',
  defaultText: '', defaultColour: '#ffffff', defaultAccent: '#ffffff', multiline: true,
  defaultFontId: 'fredoka', maxCharsPerLine: 11, maxLines: 2, fixedFit: true, placement: true, hideAccent: true, monoSlot: true,
  textLabel: 'Name on the cape',
  textSwatches: ['#ffffff', '#ffd60a', '#000000', '#fdb563', '#ff5c9d', '#34c759'],
  // Star bounds in sign layer local space (layer scale ~200%):
  slot: { cx: -1, cy: 2, w: 62, h: 54 },
}

const mobileDuck: PresetDef = {
  id: 'mobile-duck', category: 'characters', slotType: 'both', name: 'Mobile Duck', sub: 'Your logo or name on every device screen',
  defaultText: '', defaultColour: '#ffffff', defaultAccent: '#ffffff', multiline: true,
  defaultFontId: 'fredoka', maxCharsPerLine: 10, maxLines: 2, fixedFit: true, placement: true, hideAccent: true, monoSlot: true,
  textLabel: 'Name on the screens',
  textHint: 'Shown on the phone, computer and laptop as they cycle.',
  textSwatches: ['#ffffff', '#ffd60a', '#000000', '#fdb563', '#ff5c9d', '#34c759'],
  // Slot = the phone/computer plane size (112x93); each device
  // scales it to its own plane, centred on the plane centre.
  slot: { cx: 0, cy: 0, w: 112, h: 93 },
}

const newspaperDuck: PresetDef = {
  // v8.11.1: logo only — text editing removed (too small to read).
  id: 'newspaper-duck', category: 'characters', slotType: 'logo', name: 'News Paper Duck', sub: 'Your logo on the newspaper',
  defaultText: '', defaultColour: '#ffffff', defaultAccent: '#ffffff', multiline: false,
  fixedFit: true, placement: true, hideAccent: true, monoSlot: true,
  textSwatches: ['#ffffff', '#ffd60a', '#000000', '#fdb563', '#ff5c9d', '#34c759'],
  // Plane bounds in ind 11 local space (parent paper):
  slot: { cx: 0, cy: 2, w: 62, h: 42 },
}

const operatorDuck: PresetDef = {
  // v8.11.1: two-step words like the original rotation (Big Update
  // -> Coming Soon -> logo), logo replaces the TG logo step.
  id: 'operator-duck', category: 'characters', slotType: 'both', paid: true, priceStars: 50, name: 'Operator Duck', sub: 'Two-step words or your logo on the operator board',
  defaultText: '', defaultColour: '#30a3e6', defaultAccent: '#30a3e6', multiline: true,
  defaultFontId: 'fredoka', maxCharsPerLine: 12, maxLines: 2, fixedFit: true, placement: true, hideAccent: true, monoSlot: true,
  textLabel: 'Board words — step 1',
  textHint: 'Leave empty to keep “Big Update”. Step 2 below replaces “Coming Soon”, then your logo step follows.',
  textSwatches: ['#30a3e6', '#000000', '#ff4d4d', '#8d52c1', '#34c759', '#ff9f1c'],
  // Step lettering world bounds: Big Update x136..475 y28..100,
  // Coming Soon x120..487 y30..100 — slot is that board-top area.
  slot: { cx: 304, cy: 65, w: 350, h: 76 },
  secondary: {
    label: 'Board words — step 2', hint: 'Leave empty to keep “Coming Soon”',
    defaultText: '', maxChars: 26, multiline: true, maxLines: 2, maxCharsPerLine: 12,
    placeholder: 'e.g. Coming Soon',
    slot: { cx: 304, cy: 65, w: 350, h: 76 },
  },
  // TG logo step world bounds x152..409 y84..293 (drift animated).
  logoSlot: { cx: 280, cy: 188, w: 250, h: 205 },
}

const nokiaPhone: PresetDef = {
  // v8.11.1: the pixel plane itself is replaced — user logo/name is
  // pixelated through the original dither morph stages, mono black
  // like the screen. No separate carrier-name placement.
  id: 'nokia-phone', category: 'characters', slotType: 'both', paid: true, priceStars: 50, name: 'Nokia Phone', sub: 'Your logo or name as the pixel plane',
  defaultText: '', defaultColour: '#000000', defaultAccent: '#000000', multiline: true,
  defaultFontId: 'jetbrains-mono', maxCharsPerLine: 8, maxLines: 2, fixedFit: true, placement: true, hideAccent: true, monoSlot: true,
  textLabel: 'Pixel name',
  textHint: 'Replaces the pixel plane — a short name reads best in pixels.',
  textSwatches: ['#000000', '#ffffff', '#7d0909', '#004ba5', '#1e7a46', '#8d52c1'],
  // Pixel plane area in morph-comp local space (comp bounds
  // x60..392 y104..440 across stages; settled plane ~x88..392
  // y148..396).
  slot: { cx: 240, cy: 270, w: 300, h: 258 },
}

const newYearDuck: PresetDef = {
  // Year numbers in the original digit style (blue fill, dark
  // outline + extrude, locked); tummy text below is normal text
  // with its own font/colour/placement. defaultColour is the
  // tummy colour (normal dark on the yellow tummy).
  id: 'new-year-duck', category: 'characters', slotType: 'text', name: 'New Year Duck', sub: 'Change the year, add tummy text',
  defaultText: '2025', defaultColour: '#16202b', defaultAccent: '#008fca', multiline: false,
  defaultFontId: 'fredoka', maxCharsPerLine: 4, maxLines: 1, fixedFit: true, placement: true, hideAccent: true, numeric: true, lockedStyle: true,
  textLabel: 'Year',
  textHint: 'Up to 4 digits, in the same style as the original 2025.',
  // Optional tummy text, in body layer (ind 22) local space: the
  // clean yellow tummy centre, clear of the wing pocket (right)
  // and highlight (left). Parented to the body server-side so it
  // sways/squashes with the duck.
  secondary: {
    label: 'Tummy text', hint: 'Optional words on the duck’s tummy — leave empty to skip it',
    defaultText: '', maxChars: 24, multiline: true, maxLines: 2, maxCharsPerLine: 12,
    placeholder: 'Your name',
    slot: { cx: -25, cy: 28, w: 168, h: 72 },
  },
  textSwatches: ['#16202b', '#ffffff', '#008fca', '#e5484d', '#7d3c98', '#1e7a46'],
  // Year lettering across the top (digit centres x79..437 world,
  // ~165 tall); slot is that whole area.
  slot: { cx: 60, cy: 45, w: 480, h: 170 },
}

const hahaDuck: PresetDef = {
  // Text only: purple hand lettering "HAHA, CLASSIC" across the
  // top (comp ind 2-10, per-letter bounce, parent text null).
  // Slot coords are text-null local space.
  id: 'haha-duck', category: 'characters', slotType: 'text', name: 'HaHa Duck', sub: 'Your words in the duck’s purple lettering',
  defaultText: '', defaultColour: '#8d52c1', defaultAccent: '#8d52c1', multiline: true,
  defaultFontId: 'comic-neue', maxCharsPerLine: 16, maxLines: 2,
  fixedFit: true, placement: true, hideAccent: true,
  textLabel: 'Words above the duck',
  textHint: 'Replaces HAHA, CLASSIC in the same purple style — letters bounce like the original.',
  textSwatches: ['#8d52c1', '#000000', '#ff4d4d', '#2aabee', '#1e7a46', '#ff8a00'],
  slot: { cx: 94, cy: 68, w: 470, h: 105 },
}

const peachSlap: PresetDef = {
  // 18+ supplied emoji animation (512 canvas, Telegram scales
  // emoji down): a hand slaps the peach at frame 30 and a red
  // hand mark (ind 5 "mark") appears on it, holds, then fades
  // out by frame 82. Logo (upper) and name (below) take the
  // mark's place and show with the slap in the same way, both
  // together. Coordinates are mark-layer local space: the mark
  // path spans x-158..64, y-98..118 (centre -47,10).
  id: 'peach-slap', category: 'adult', slotType: 'both', name: 'Peach Slap', sub: 'Logo and name stamped by the slap',
  defaultText: '', defaultColour: '#e10000', defaultAccent: '#e10000', multiline: true,
  defaultFontId: 'fredoka', maxCharsPerLine: 10, maxLines: 2,
  fixedFit: true, placement: true, hideAccent: true, blurred: true, monoSlot: true,
  textLabel: 'Name in the slap mark', defaultContent: 'logo',
  textHint: 'Shows with the slap like the hand mark, then fades — logo and name can be used together.',
  textSwatches: ['#e10000', '#ffffff', '#000000', '#7d0026', '#ffd60a', '#2aabee'],
  slot: { cx: -47, cy: 62, w: 200, h: 64 },
  logoSlot: { cx: -47, cy: -38, w: 170, h: 120 },
}

const botty: PresetDef = {
  // 18+ supplied: heart tattoo on the left cheek (comp ind 3,
  // parent cheek wiggle) is the branding spot — logo upper +
  // name below, both together, replacing the tattoo. Comp-space
  // coords (precomp scaled 114%): heart centre ~(160,306).
  id: 'botty', category: 'adult', slotType: 'both', name: 'Botty Tattoo', sub: 'Logo and name as the cheek tattoo',
  defaultText: '', defaultColour: '#ff3c40', defaultAccent: '#ff3c40', multiline: true,
  defaultFontId: 'fredoka', maxCharsPerLine: 10, maxLines: 2,
  fixedFit: true, placement: true, hideAccent: true, blurred: true, monoSlot: true,
  logoDefaultColour: '#ff3c40',
  logoSwatches: ['#ff3c40', '#ffffff', '#000000', '#2362aa', '#ffd60a', '#ff5c9d'],
  textLabel: 'Name under the logo', defaultContent: 'logo',
  textHint: 'Replaces the heart tattoo — logo and name can be used together.',
  textSwatches: ['#ff3c40', '#ffffff', '#000000', '#2362aa', '#ffd60a', '#ff5c9d'],
  slot: { cx: 170, cy: 345, w: 130, h: 48 },
  logoSlot: { cx: 160, cy: 270, w: 115, h: 90 },
}

const peachWaistband: PresetDef = {
  // 18+ supplied (30fps normalised to 60fps server-side). Two
  // slots, both together: (1) the white credit lettering on the
  // waistband (ind 2) — per-letter groups following the band
  // arc (local centres x36..197, rising to the right, rotations
  // +8deg -> -25deg, cap height ~25, opacity 57) — the user's
  // name replaces it along the same arc in the same style;
  // (2) the red hand-print shadow on the cheek (ind 3, parent
  // cheek ind 5) — the user's logo stamps in its place with
  // the slap timing. Slot coords are credit-layer local (arc
  // bounding box); logoSlot coords are shadow-layer local
  // (hand-print bounds x-191..51 y-80..155, centre -70,38).
  id: 'peach-waistband', category: 'adult', slotType: 'both', name: 'Peach Waistband', sub: 'Name on the waistband, logo in the slap mark',
  defaultText: '', defaultColour: '#ffffff', defaultAccent: '#ffffff', multiline: false,
  defaultFontId: 'fredoka', maxCharsPerLine: 12, maxLines: 1,
  fixedFit: true, placement: true, hideAccent: true, blurred: true, monoSlot: true,
  logoDefaultColour: '#e83d2c',
  logoSwatches: ['#e83d2c', '#ffffff', '#000000', '#7d0026', '#ffd60a', '#2aabee'],
  textLabel: 'Name on the waistband', defaultContent: 'text',
  textHint: 'Follows the waistband curve like the original lettering. Add a logo too — it stamps on the cheek when the slap lands.',
  textSwatches: ['#ffffff', '#ffd60a', '#000000', '#ff5c9d', '#2aabee', '#ff3c40'],
  slot: { cx: 117, cy: -18, w: 182, h: 56 },
  logoSlot: { cx: -70, cy: 38, w: 140, h: 160 },
}

const identityCard: PresetDef = {
  // Native identity-card emoji (512 canvas): photo box left,
  // bold name + phone/address lines right, signature + globe.
  // Logo replaces the photo head, name replaces "Jo Appleseed",
  // details replace the phone/address lines — all together,
  // letters pop in staggered like the original. Slot coords are
  // TEXT-null local space (name x-26..164, details below it);
  // logoSlot is photo-box local space (148x148 frame).
  id: 'identity-card', category: 'badges-gifts', slotType: 'both', name: 'Identity Card', sub: 'Your logo, name and details on an ID card',
  defaultText: '', defaultColour: '#000000', defaultAccent: '#000000', multiline: false,
  defaultFontId: 'inter', maxCharsPerLine: 18, maxLines: 1,
  fixedFit: true, placement: true, hideAccent: true, monoSlot: true,
  logoDefaultColour: '#000000',
  logoSwatches: ['#000000', '#ffffff', '#2aabee', '#ff4d4d', '#8d52c1', '#1e7a46'],
  textLabel: 'Name on the card', defaultContent: 'text',
  textHint: 'Logo goes in the photo box, details below the name — logo, name and details can all be used together.',
  textSwatches: ['#000000', '#ffffff', '#2aabee', '#ff4d4d', '#8d52c1', '#1e7a46'],
  slot: { cx: 62, cy: 24, w: 190, h: 30 },
  logoSlot: { cx: 0, cy: 0, w: 132, h: 132 },
  secondary: {
    label: 'Details — username / address',
    hint: 'One detail a line, like the phone and address lines',
    defaultText: '', maxChars: 66, multiline: true, maxLines: 3, maxCharsPerLine: 22,
    placeholder: '@username',
    slot: { cx: 62, cy: 73, w: 190, h: 56 },
  },
}

export const PRESETS: PresetDef[] = [duckTag, angryDuck, pepeBanner, helloDuck, announcementDuck, pressDuck, storeDuck, developerSaying, bdayDuck, flyingDuck, mobileDuck, newspaperDuck, operatorDuck, nokiaPhone, newYearDuck, hahaDuck, verifiedBadge, giftNotebook, flexButton, faceCard, flag, identityCard, cubeText, afterDark, peachSlap, botty, peachWaistband]

/** Owner-set pricing override (admin panel, stored server-side in
    Vercel Blob). Merged over the code defaults at app load so the
    All | Free | Paid tabs and badges reflect the owner's toggles
    without a redeploy. */
export type PresetPricing = { id: string; paid: boolean; priceStars: number }

export function applyPresetPricing(
  presets: PresetDef[],
  pricing: PresetPricing[] | undefined,
): PresetDef[] {
  if (!pricing?.length) return presets
  const byId = new Map(pricing.map(p => [p.id, p]))
  let changed = false
  const next = presets.map(preset => {
    const override = byId.get(preset.id)
    if (!override) return preset
    const paid = Boolean(override.paid)
    const priceStars = Math.max(1, Math.floor(override.priceStars) || preset.priceStars || 50)
    // Identity preservation (v8.14.2): the catalog re-fetches every
    // 15s for live pricing. Returning fresh preset objects when
    // nothing changed made the open editor rebuild its TGS preview
    // on every poll ("updating multiple times"). Unchanged presets
    // keep their object identity; an unchanged catalog returns the
    // exact same array so React state does not churn at all.
    if (Boolean(preset.paid) === paid && (preset.priceStars ?? 50) === priceStars) return preset
    changed = true
    return { ...preset, paid, priceStars }
  })
  return changed ? next : presets
}
