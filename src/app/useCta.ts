import { useEffect, useRef } from 'react'
import type { CtaState, Ctx } from './types'

/** Register the screen's primary action in the shell action bar
    (in the flex column, so scroll content shrinks instead of sliding
    under it). Cleared on unmount. */
export function useCta(ctx: Ctx, cta: CtaState) {
  const ref = useRef(cta)
  ref.current = cta
  useEffect(() => {
    ctx.setCta({ ...ref.current, onClick: () => ref.current.onClick() })
    return () => ctx.setCta(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cta.label, cta.disabled, cta.busy, cta.hidden])
}
