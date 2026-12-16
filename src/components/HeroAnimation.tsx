import { useEffect, useState } from 'react'
import { TgsPreview } from './TgsPreview'

/**
 * Hero TGS animation. Drop a replacement file at
 * `public/assets/hero-animation.tgs` and it is used automatically;
 * until then the bundled placeholder animation below is shown.
 */
const FALLBACK_TGS = 'data:application/x-tgsticker;base64,H4sIAAAAAAACA61V227bMAz9FYPPnCDJd7112NYP6LAXww9erCRGEtuQ3bVB4H8fRCkXN+kwNH2xLR7xiOYhqQOMqwGUQPgDCmIWMwkISwMq4QhND4ojdD0oITnCC6hYSIS1f7c7UPBTb/XKVLvgaWwWG20Aoa5rcqyGQY8DqKJE2FZ7bez34QQ3bU1Hj3tQkWfzJMGDGV86swGEwdCmzQDqAJ19VOS9ASU4nxDMzGYtvbcIshQHGAm1p8s4QZkkyEsEfVyHktaNdXsFVXAWyRJhD6oQ5YTuVAfEmQd4OU1IzOEltafSb476IHXyz6ize6jzWdTZZ0ZNtTIPe7Je1Uwoh8aE0vb3JBM8wjxCwY8h5glamzPcKdqMS7897U7ZriPPUHB5H/lRuBnXZ0V+ku6CbLIoVJ0TZF312rWxbVtY2X5vxrNhWMOxWU9SH+x0KUjwULJYlFiEXLA4RJGlLLXrKBEst+VwxkIZMZmXSH5RmrOIFoKzKD2DMWfC+3nIc7okFAW3pfzfz5Iy9AGvBajRPGubKhpkv/Ri7EzQV6NNyK4FBQ/fvn4PvP3J5jH4Ejya7rkHhHUNalltB01CUGaXgO/NO4Hwe0fWld3Qg5I+0ef24siZlMhZGgnkLE9DtO8oSwhIrU3mpO1cLZdSJ9REpXUJOqG8HBNS0fhffjRV3eh2DH402y2cfmS0JdJfBXdjIvD5LPBWwbmrw1uj/laC3LVkqnZYdmYHU/k2vup0ubQ9qBBh0bxSCn1S7UrcEO1arPL6khzc5CKqqZz+AvS6ucViBwAA'

export function HeroAnimation() {
  const [src, setSrc] = useState(FALLBACK_TGS)
  useEffect(() => {
    let objectUrl = ''
    let active = true
    fetch('/assets/hero-animation.tgs')
      .then(async response => {
        if (!response.ok) return
        const buffer = await response.arrayBuffer()
        const bytes = new Uint8Array(buffer)
        // TGS is gzipped; ignore SPA fallback HTML for a missing asset.
        if (!active || bytes[0] !== 0x1f || bytes[1] !== 0x8b) return
        objectUrl = URL.createObjectURL(new Blob([buffer], { type: 'application/x-tgsticker' }))
        setSrc(objectUrl)
      })
      .catch(() => { /* placeholder stays */ })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [])
  return (
    <div className="hero-animation" aria-hidden="true">
      <TgsPreview src={src} />
    </div>
  )
}
