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
export type PresetCategory = 'ours' | 'telegram-duck' | 'telegram-gifts' | 'verified-badges' | 'pepe-frog'
export const PRESET_CATEGORIES: Array<{ id: PresetCategory; name: string; sub: string }> = [
  { id: 'ours', name: 'Our Presets', sub: 'Our own animated set — text or logo inside' },
  { id: 'telegram-duck', name: 'Telegram Duck', sub: 'The duck, holding your words' },
  { id: 'telegram-gifts', name: 'Telegram Gifts', sub: 'Gift-style animations for your words' },
  { id: 'verified-badges', name: 'Verified Badges', sub: 'Your logo or name inside the verified seal' },
  { id: 'pepe-frog', name: 'Pepe Frog', sub: 'Pepe holding a banner with your name' },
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
  pushOption?: boolean
  /** Editor label for the main text field. */
  textLabel?: string
  /** Template preset: fixed fit, swatch colours, size slider only. */
  fixedFit?: boolean
  /** Show our row-count picker (duck tag / flex button). */
  lineSelector?: boolean
  /** Slot content is tilted by this many degrees (notebook page). */
  slotRotation?: number
  /** Second editable text (notebook pen line). */
  secondary?: { label: string; hint: string; defaultText: string; maxChars: number; slot: { cx: number; cy: number; w: number; h: number } }
  slot: { cx: number; cy: number; w: number; h: number }
}


const jelly: PresetDef = {
  id: 'jelly', category: 'ours', slotType: 'both', name: 'Jelly Lettering', sub: 'Squashy pink-and-blue jelly text',
  defaultText: 'jelly', defaultColour: '#ffffff', defaultAccent: '#e5488f', multiline: true,
  slot: { cx: 256, cy: 256, w: 360, h: 200 }
}

const button: PresetDef = {
  id: 'button', category: 'ours', slotType: 'both', name: 'Press Button', sub: 'Logo or text on a 3D button',
  defaultText: 'PRESS', defaultColour: '#ffffff', defaultAccent: '#2f7bff', multiline: true,
  slot: { cx: 256, cy: 252, w: 300, h: 150 }
}

const tag: PresetDef = {
  id: 'tag', category: 'ours', slotType: 'both', name: 'Swing Tag', sub: 'Your text on a hanging tag',
  defaultText: 'HELLO!', defaultColour: '#3a2a12', defaultAccent: '#f2c879', multiline: true,
  slot: { cx: 256, cy: 330, w: 270, h: 170 }
}

const bubble: PresetDef = {
  id: 'bubble', category: 'ours', slotType: 'both', name: 'Speech Bubble', sub: 'Pop-in chat bubble',
  defaultText: 'Hi there!', defaultColour: '#16202b', defaultAccent: '#ffffff', multiline: true,
  slot: { cx: 256, cy: 238, w: 320, h: 190 }
}

const neon: PresetDef = {
  id: 'neon', category: 'ours', slotType: 'both', name: 'Neon Sign', sub: 'Flickering neon glow sign',
  defaultText: 'OPEN', defaultColour: '#7df9ff', defaultAccent: '#ff5c9e', multiline: true,
  slot: { cx: 256, cy: 256, w: 340, h: 180 }
}

const stamp: PresetDef = {
  id: 'stamp', category: 'ours', slotType: 'both', name: 'Stamp Slam', sub: 'Rubber stamp slam',
  defaultText: 'APPROVED', defaultColour: '#d92b2b', defaultAccent: '#d92b2b', multiline: true,
  slot: { cx: 256, cy: 256, w: 300, h: 150 }
}

const balloon: PresetDef = {
  id: 'balloon', category: 'ours', slotType: 'both', name: 'Balloon Float', sub: 'Text on a floating balloon',
  defaultText: 'YAY!', defaultColour: '#ffffff', defaultAccent: '#e4572e', multiline: true,
  slot: { cx: 256, cy: 216, w: 260, h: 180 }
}

const ribbon: PresetDef = {
  id: 'ribbon', category: 'ours', slotType: 'both', name: 'Ribbon Banner', sub: 'Waving ribbon banner',
  defaultText: "LET'S GO", defaultColour: '#ffffff', defaultAccent: '#1e7a46', multiline: false,
  slot: { cx: 256, cy: 256, w: 330, h: 120 }
}

const duckTag: PresetDef = {
  id: 'duck-tag', category: 'telegram-duck', slotType: 'text', name: 'Duck Tag', sub: 'Duck holding a tag with your words',
  defaultText: 'HELLO!', defaultColour: '#000000', defaultAccent: '#ff0000', multiline: true,
  defaultFontId: 'russo-one', maxCharsPerLine: 15, maxLines: 3, fixedFit: true, lineSelector: true,
  textSwatches: ['#000000', '#ffffff', '#ff4d4d', '#2aabee', '#8d52c1', '#34c759'],
  accentSwatches: ['#ff0000', '#2aabee', '#8e5cf7', '#34c759', '#ff9f1c', '#ff5c9d'],
  accentLabel: 'Tag outline',
  // Tag text layer local space: fitted into an 80x30 box around origin,
  // then the layer transform below animates it onto the tag.
  slot: { cx: 0, cy: 0, w: 80, h: 30 }
}

const angryDuck: PresetDef = {
  id: 'angry-duck', category: 'telegram-duck', slotType: 'text', name: 'Angry Duck', sub: 'Your headline over the angry duck',
  defaultText: "I'm angry!", defaultColour: '#8d52c1', defaultAccent: '#8d52c1', multiline: false,
  defaultFontId: 'russo-one', maxCharsPerLine: 30, maxLines: 1, fixedFit: true, hideAccent: true, pushOption: true,
  textSwatches: ['#8d52c1', '#ffffff', '#ffd60a', '#ff4d4d', '#34c759', '#2aabee'],
  // Original title area: centred (272.607, 42.178), 450x60 box at 0.9 fit.
  slot: { cx: 272.607, cy: 42.178, w: 405, h: 54 }
}

const cubeText: PresetDef = {
  id: 'cube-text', category: 'ours', slotType: 'both', name: 'Cube Words', sub: 'Your words or logo on a bouncing cube',
  defaultText: 'FORGE', defaultColour: '#ffffff', defaultAccent: '#3b87ff', multiline: true,
  defaultFontId: 'roboto', maxCharsPerLine: 30, maxLines: 5, fixedFit: true,
  textSwatches: ['#ffffff', '#000000', '#ffd60a', '#ff4d4d', '#34c759', '#2aabee'],
  accentSwatches: ['#3b87ff', '#8e5cf7', '#ff5c9d', '#34c759', '#ff9f1c', '#16202b'],
  accentLabel: 'Cube colour',
  slot: { cx: 256, cy: 256, w: 280, h: 280 }
}

const giftNotebook: PresetDef = {
  id: 'gift-notebook', category: 'telegram-gifts', slotType: 'text', name: 'Gift Notebook', sub: 'A note written inside a gift notebook',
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
  id: 'flex-button', category: 'telegram-gifts', slotType: 'both', name: 'Flex Button', sub: 'Your logo or words on a springy button',
  defaultText: 'PRESS ME', defaultColour: '#ffffff', defaultAccent: '#ffffff', multiline: true,
  defaultFontId: 'inter', maxCharsPerLine: 15, maxLines: 3, fixedFit: true, lineSelector: true,
  hideAccent: true,
  textSwatches: ['#ffffff', '#000000', '#ff4d4d', '#2aabee', '#8d52c1', '#34c759'],
  slot: { cx: 0, cy: 0, w: 165, h: 140 }
}


const verifiedBadge: PresetDef = {
  id: 'verified-badge', category: 'verified-badges', slotType: 'both', name: 'Verified Badge', sub: 'Your logo or initials inside the seal',
  defaultText: '', defaultColour: '#ffffff', defaultAccent: '#2499ff', multiline: true,
  defaultFontId: 'inter', maxCharsPerLine: 12, maxLines: 2, fixedFit: true, textLabel: 'Initials / short name',
  textSwatches: ['#ffffff', '#000000', '#ffd60a', '#ff4d4d', '#34c759', '#2aabee'],
  accentSwatches: ['#2499ff', '#8e5cf7', '#34c759', '#f5a623', '#ff5c9d', '#16202b'],
  accentLabel: 'Badge colour',
  slot: { cx: 256, cy: 256, w: 220, h: 220 },
}


const pepeBanner: PresetDef = {
  id: 'pepe-banner', category: 'pepe-frog', slotType: 'both', name: 'Pepe Banner', sub: 'Pepe holding a banner with your name or logo',
  defaultText: '', defaultColour: '#000000', defaultAccent: '#eae2a7', multiline: true,
  defaultFontId: 'baloo-2', maxCharsPerLine: 16, maxLines: 3, fixedFit: true, lineSelector: true,
  textLabel: 'Name on the banner',
  textSwatches: ['#000000', '#ffffff', '#ff4d4d', '#2aabee', '#8d52c1', '#1e7a46'],
  accentSwatches: ['#eae2a7', '#ffffff', '#ffd60a', '#ffb3c7', '#a7e8bd', '#a8d8ff'],
  accentLabel: 'Banner colour',
  // Banner rect in layer-3 local space: centre (262.5, 88.6),
  // 497x154; slot is the safe inner area the original name occupied.
  slot: { cx: 262.5, cy: 88.6, w: 440, h: 118 },
}

export const PRESETS: PresetDef[] = [jelly, neon, ribbon, button, tag, stamp, balloon, bubble, cubeText, duckTag, angryDuck, giftNotebook, flexButton, verifiedBadge, pepeBanner]
