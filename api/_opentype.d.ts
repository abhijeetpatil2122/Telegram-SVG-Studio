declare module 'opentype.js' {
  export type PathCommand = {
    type: string
    x?: number; y?: number; x1?: number; y1?: number; x2?: number; y2?: number
  }
  export type Glyph = {
    advanceWidth?: number
    getPath: (x: number, y: number, fontSize: number) => { commands: PathCommand[] }
  }
  export type Font = {
    unitsPerEm: number
    charToGlyph: (ch: string) => Glyph
    charToGlyphIndex: (ch: string) => number
    names?: { fontFamily?: { en?: string }; fullName?: { en?: string } }
  }
  export function parse(buffer: ArrayBuffer): Font
  const opentype: { parse: typeof parse }
  export default opentype
}
