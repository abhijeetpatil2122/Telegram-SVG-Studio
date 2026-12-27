import { useEffect, useState } from 'react'
import { ArrowDownToLine } from 'lucide-react'
import type { ConvertResult, Ctx } from '../app/types'
import { formatBytes } from '../lib/format'
import { TgsPreview } from './Preview'
import { Spinner, TelegramPlane } from './ui'

/* Convert result: preview, Send to chat primary (inner plane glyph
   only) with download icon beside it, format downloads below. Every
   button carries its own solid loading state. */

function useObjectUrl(blob: Blob | null | undefined): string {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!blob) { setUrl(''); return }
    const next = URL.createObjectURL(blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [blob])
  return url
}

export function SendRow({ ctx, blob, filename, type, label, paid }: {
  ctx: Ctx
  blob: Blob
  filename: string
  type: string
  label: string
  paid?: { presetId: string; unlockToken?: string; creationParams?: Record<string, unknown> }
}) {
  if (ctx.canSend) {
    return (
      <div className="send-row">
        <button type="button" className="btn btn-primary send-main" disabled={Boolean(ctx.sending)}
          onClick={() => void ctx.sendToChat(blob, filename, paid)}>
          {ctx.sending === filename ? <Spinner /> : <TelegramPlane size={20} />}
          {ctx.sending === filename ? 'Sending…' : 'Send to chat'}
        </button>
        <button type="button" className="btn btn-icon" aria-label={`Download ${label}`} title={`Download ${label}`}
          disabled={Boolean(ctx.downloading)} onClick={() => void ctx.download(blob, filename, type)}>
          {ctx.downloading === filename ? <Spinner size={18} /> : <ArrowDownToLine size={18} />}
        </button>
      </div>
    )
  }
  return (
    <>
      <div className="send-row">
        <button type="button" className="btn btn-primary send-main" disabled={Boolean(ctx.downloading)}
          onClick={() => void ctx.download(blob, filename, type)}>
          {ctx.downloading === filename ? <Spinner /> : <ArrowDownToLine size={17} />}
          {ctx.downloading === filename ? 'Preparing…' : `Download ${label}`}
        </button>
      </div>
      <p className="hint send-hint">{ctx.inside
        ? 'Send to chat unlocks once @TgsForgeBot is connected (bot token in Vercel).'
        : 'Open inside Telegram via @TgsForgeBot to send stickers straight to chat.'}</p>
    </>
  )
}

export function DownloadButtons({ ctx, files }: {
  ctx: Ctx
  files: Array<{ blob: Blob | null; filename: string; type: string; label: string }>
}) {
  return (
    <div className="download-row">
      {files.map(f => (
        <button key={f.label} type="button" className="btn btn-file" disabled={!f.blob || Boolean(ctx.downloading)}
          onClick={() => void ctx.download(f.blob, f.filename, f.type)}>
          {ctx.downloading === f.filename ? <Spinner size={15} /> : <ArrowDownToLine size={15} />}
          {ctx.downloading === f.filename ? 'Preparing…' : f.label}
        </button>
      ))}
    </div>
  )
}

export function ResultCard({ result, base, ctx }: { result: ConvertResult; base: string; ctx: Ctx }) {
  const tgsUrl = useObjectUrl(result.tgsBlob)
  const pngUrl = useObjectUrl(result.pngBlob)
  const webmUrl = useObjectUrl(result.webmBlob)
  const svgBlob = result.svg ? new Blob([result.svg], { type: 'image/svg+xml' }) : null
  const primary = result.webmBlob
    ? { blob: result.webmBlob, filename: `${base}.webm`, type: 'video/webm', label: 'WebM' }
    : result.tgsBlob
      ? { blob: result.tgsBlob, filename: `${base}.tgs`, type: 'application/x-tgsticker', label: 'TGS' }
      : result.webpBlob
        ? { blob: result.webpBlob, filename: `${base}.webp`, type: 'image/webp', label: 'WebP' }
        : null
  const files = [
    ...(result.webmBlob ? [{ blob: result.webmBlob, filename: `${base}.webm`, type: 'video/webm', label: 'WebM' }] : []),
    { blob: result.tgsBlob, filename: `${base}.tgs`, type: 'application/x-tgsticker', label: 'TGS' },
    { blob: result.webpBlob, filename: `${base}.webp`, type: 'image/webp', label: 'WebP' },
    { blob: result.pngBlob, filename: `${base}.png`, type: 'image/png', label: 'PNG' },
    { blob: svgBlob, filename: `${base}.svg`, type: 'image/svg+xml', label: 'SVG' },
  ]
  return (
    <section className="card result-card">
      <div className="result-stage checker">
        {webmUrl
          ? <video src={webmUrl} className="result-video" muted playsInline preload="metadata" controls />
          : tgsUrl
            ? <TgsPreview src={tgsUrl} autoplay={ctx.settings.autoplay} />
            : pngUrl
              ? <img src={pngUrl} alt="Result" />
              : <p>No preview</p>}
      </div>
      <p className="result-meta">
        {result.webmBlob ? `Animated WebM · ${formatBytes(result.webmBlob.size)}${result.webmBlob.size > 256 * 1024 ? ' · over Telegram 256 KB video-sticker cap' : ''} · ` : ''}
        {result.tgsBlob ? `TGS ${formatBytes(result.tgsBytes)} · ${result.paths} paths · ${result.profile}` : 'Static export ready'}
        {result.webmNote ? ` · ${result.webmNote}` : ''}{result.note ? ` · ${result.note}` : ''}
      </p>
      {primary && <SendRow ctx={ctx} {...primary} />}
      <DownloadButtons ctx={ctx} files={files} />
    </section>
  )
}
