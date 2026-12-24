/* Client-side slot helpers. Glyph/logo fitting and TGS generation run
   server-side in /api/preset; the client only lists fonts, reads an
   uploaded font's name + bytes to send, and holds style types. */

export type SlotStyle = {
  colour: string
  gradient: boolean
  gradientTo: string
  outline: boolean
  outlineWidth: number
  outlineColour: string
  /** 50..160 percent of the slot fit */
  size: number
  dx: number
  dy: number
  rotation: number
}

export const SLOT_FONTS = [
  { name: 'Inter', family: 'Inter', id: 'inter', stack: '"Inter", system-ui, sans-serif' },
  { name: 'Roboto', family: 'Roboto', id: 'roboto', stack: '"Roboto", system-ui, sans-serif' },
  { name: 'Open Sans', family: 'Open Sans', id: 'open-sans', stack: '"Open Sans", system-ui, sans-serif' },
  { name: 'Montserrat', family: 'Montserrat', id: 'montserrat', stack: '"Montserrat", system-ui, sans-serif' },
  { name: 'Poppins', family: 'Poppins', id: 'poppins', stack: '"Poppins", system-ui, sans-serif' },
  { name: 'Luckiest', family: 'Luckiest Guy', id: 'luckiest-guy', stack: '"Luckiest Guy", "Baloo 2", system-ui, sans-serif' },
  { name: 'Baloo', family: 'Baloo 2', id: 'baloo-2', stack: '"Baloo 2", system-ui, sans-serif' },
  { name: 'Fredoka', family: 'Fredoka', id: 'fredoka', stack: '"Fredoka", system-ui, sans-serif' },
  { name: 'Pacifico', family: 'Pacifico', id: 'pacifico', stack: '"Pacifico", cursive' },
  { name: 'Playfair', family: 'Playfair Display', id: 'playfair-display', stack: '"Playfair Display", Georgia, serif' },
  { name: 'Mono', family: 'JetBrains Mono', id: 'jetbrains-mono', stack: '"JetBrains Mono", ui-monospace, monospace' },
  { name: 'Anton', family: 'Anton', id: 'anton', stack: '"Anton", Impact, sans-serif' },
  { name: 'Comic', family: 'Comic Neue', id: 'comic-neue', stack: '"Comic Neue", cursive' },
  { name: 'Russo', family: 'Russo One', id: 'russo-one', stack: '"Russo One", system-ui, sans-serif' },
  { name: 'Lobster', family: 'Lobster', id: 'lobster', stack: '"Lobster", cursive' },
  { name: 'Caveat', family: 'Caveat', id: 'caveat', stack: '"Caveat", cursive' },
  { name: 'Grotesk', family: 'Space Grotesk', id: 'space-grotesk', stack: '"Space Grotesk", system-ui, sans-serif' },
  { name: 'Stencil', family: 'Saira Stencil One', id: 'saira-stencil-one', stack: '"Saira Stencil One", Impact, sans-serif' },
  { name: 'Shoulders', family: 'Big Shoulders Display', id: 'big-shoulders-display', stack: '"Big Shoulders Display", sans-serif' },
]

export async function parseUploadedFont(file: File): Promise<{ name: string; base64: string }> {
  if (file.size > 8 * 1024 * 1024) throw new Error('That font file is over 8 MB.')
  const buffer = await file.arrayBuffer()
  const { parse: parseFont } = await import('opentype.js')
  const font = parseFont(buffer)
  const name = font.names?.fontFamily?.en || font.names?.fullName?.en || file.name.replace(/\.[^.]+$/, '')
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return { name, base64: btoa(binary) }
}
