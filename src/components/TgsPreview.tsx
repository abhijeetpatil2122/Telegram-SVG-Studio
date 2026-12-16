import { useEffect, useRef, useState } from 'react'

export function TgsPreview({ src }: { src: string }) {
  const mount = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    // @ts-expect-error The package exposes its TGS web component through this ESM file.
    import('@lottiefiles/lottie-player/dist/tgs-player.esm.js')
      .then(() => { if (active) setReady(true) })
      .catch(() => { if (active) setError('The TGS preview renderer could not be loaded.') })
    return () => { active = false }
  }, [])
  useEffect(() => {
    const host = mount.current
    if (!host || !ready || !src) return
    setError('')
    const player = document.createElement('tgs-player') as HTMLElement
    player.setAttribute('src', src)
    player.setAttribute('autoplay', '')
    player.setAttribute('loop', '')
    player.setAttribute('mode', 'normal')
    player.setAttribute('strict', '')
    player.style.display = 'block'
    player.style.width = '100%'
    player.style.height = '100%'
    const onError = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail
      setError(Array.isArray(detail) && detail.length ? detail.join(' · ') : 'The TGS preview could not be rendered.')
    }
    player.addEventListener('error', onError)
    host.replaceChildren(player)
    return () => {
      player.removeEventListener('error', onError)
      host.replaceChildren()
    }
  }, [src, ready])
  return (
    <div className="tgs-preview-wrap">
      <div className="tgs-player-mount" ref={mount} />
      {!ready && !error && <div className="preview-loading">Loading TGS preview…</div>}
      {error && <div className="preview-warning">{error}</div>}
    </div>
  )
}

