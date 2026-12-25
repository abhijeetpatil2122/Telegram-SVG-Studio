/** Drag-to-close may only start from the grabber/head, or from
 * non-interactive content while the sheet is already scrolled to the
 * top (overscroll). Starting on a control (colour square, hue slider,
 * input, button…) or mid-scroll (guide sheet) must never close it —
 * v8.2.1: any downward touch >80px used to dismiss the sheet. */
export function sheetDragCanStart({ fromHead, interactive, scrollTop }: {
  fromHead: boolean
  interactive: boolean
  scrollTop: number
}): boolean {
  if (interactive) return false
  return fromHead || scrollTop <= 0
}

