import type { TelegramWebApp } from './telegram.js'

/* Smart Telegram CloudStorage (v8.14.17).
   CloudStorage is per Telegram user + bot, so a second account on
   the same phone can never read the first account's values — the
   isolation localStorage needed manual user-scoping for. Its hard
   limit is 4096 characters per value, so anything bigger than a
   small settings object is chunked: `<base>:0`, `<base>:1`, … hold
   3500-char slices and `<base>:meta` (written LAST, so a torn write
   never points at half-written chunks) records chunk count, total
   length and a checksum. Reads validate length + checksum and
   treat a corrupt/missing chunk as "no cloud value" — callers fall
   back to their user-scoped local mirror, never to another
   account's data. */

export const CLOUD_VALUE_LIMIT = 4096
export const CLOUD_CHUNK_SIZE = 3500
/** Hard ceiling per chunked document (~224k chars). Inventory
    recipes are compact; a logo SVG beyond this stays local-only. */
export const CLOUD_MAX_CHUNKS = 64

type Cloud = NonNullable<TelegramWebApp['CloudStorage']>

export function cloudAvailable(tg: TelegramWebApp | undefined): tg is TelegramWebApp & { CloudStorage: Cloud } {
  return Boolean(tg?.initData && tg.CloudStorage)
}

export function chunkValue(value: string, size = CLOUD_CHUNK_SIZE): string[] {
  if (!value) return ['']
  const chunks: string[] = []
  for (let i = 0; i < value.length; i += size) chunks.push(value.slice(i, i + size))
  return chunks
}

/** FNV-1a — corruption check only, not security. */
export function cloudChecksum(value: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

export type CloudMeta = { v: 1; chunks: number; length: number; sum: string }

export function cloudMetaFor(value: string, chunks: number): CloudMeta {
  return { v: 1, chunks, length: value.length, sum: cloudChecksum(value) }
}

export function parseCloudMeta(raw: string | null | undefined): CloudMeta | null {
  if (!raw) return null
  try {
    const m = JSON.parse(raw) as Partial<CloudMeta>
    if (m.v !== 1 || !Number.isSafeInteger(m.chunks) || (m.chunks as number) < 1
      || (m.chunks as number) > CLOUD_MAX_CHUNKS
      || !Number.isSafeInteger(m.length) || (m.length as number) < 0
      || typeof m.sum !== 'string') return null
    return m as CloudMeta
  } catch { return null }
}

/** Reassemble + validate. Null on any mismatch — never partial data. */
export function joinChunks(meta: CloudMeta, parts: Array<string | null | undefined>): string | null {
  if (parts.length !== meta.chunks || parts.some(p => typeof p !== 'string')) return null
  const value = parts.join('')
  return value.length === meta.length && cloudChecksum(value) === meta.sum ? value : null
}

function withTimeout<T>(promise: Promise<T>, fallback: T, ms = 2500): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>(resolve => { setTimeout(() => resolve(fallback), ms) }),
  ])
}

function cloudGetOne(cloud: Cloud, key: string): Promise<string | null> {
  return withTimeout(new Promise(resolve => {
    try {
      cloud.getItem(key, (error, value) => resolve(error ? null : value ?? null))
    } catch { resolve(null) }
  }), null)
}

function cloudGetMany(cloud: Cloud, keys: string[]): Promise<Array<string | null>> {
  if (cloud.getItems) {
    return withTimeout(new Promise(resolve => {
      try {
        cloud.getItems!(keys, (error, values) => {
          resolve(error || !values ? keys.map(() => null) : keys.map(k => values[k] ?? null))
        })
      } catch { resolve(keys.map(() => null)) }
    }), keys.map(() => null), 4000)
  }
  return Promise.all(keys.map(k => cloudGetOne(cloud, k)))
}

function cloudSetOne(cloud: Cloud, key: string, value: string): Promise<boolean> {
  if (value.length > CLOUD_VALUE_LIMIT) return Promise.resolve(false)
  return withTimeout(new Promise(resolve => {
    try {
      cloud.setItem(key, value, error => resolve(!error))
    } catch { resolve(false) }
  }), false)
}

function cloudRemoveMany(cloud: Cloud, keys: string[]): Promise<void> {
  return withTimeout(new Promise<void>(resolve => {
    try {
      if (cloud.removeItems) cloud.removeItems(keys, () => resolve())
      else if (cloud.removeItem) {
        let left = keys.length
        if (!left) return resolve()
        for (const key of keys) cloud.removeItem(key, () => { if (--left === 0) resolve() })
      } else resolve()
    } catch { resolve() }
  }), undefined)
}

export const cloudChunkKey = (base: string, index: number) => `${base}:${index}`
export const cloudMetaKey = (base: string) => `${base}:meta`

/** Read a chunked document. Null = absent, corrupt, or unavailable. */
export async function cloudGetChunked(
  tg: TelegramWebApp | undefined, base: string,
): Promise<string | null> {
  if (!cloudAvailable(tg)) return null
  const meta = parseCloudMeta(await cloudGetOne(tg.CloudStorage, cloudMetaKey(base)))
  if (!meta) return null
  const parts = await cloudGetMany(
    tg.CloudStorage,
    Array.from({ length: meta.chunks }, (_, i) => cloudChunkKey(base, i)),
  )
  return joinChunks(meta, parts)
}

/** Write a chunked document: chunks first, meta last, then stale
    chunks from a previously longer document are removed. Returns
    false (writing nothing new that a reader would trust) when the
    value exceeds the chunk ceiling or a write fails. */
export async function cloudSetChunked(
  tg: TelegramWebApp | undefined, base: string, value: string,
): Promise<boolean> {
  if (!cloudAvailable(tg)) return false
  const chunks = chunkValue(value)
  if (chunks.length > CLOUD_MAX_CHUNKS) return false
  const prevMeta = parseCloudMeta(await cloudGetOne(tg.CloudStorage, cloudMetaKey(base)))
  for (let i = 0; i < chunks.length; i++) {
    if (!await cloudSetOne(tg.CloudStorage, cloudChunkKey(base, i), chunks[i])) return false
  }
  const meta = JSON.stringify(cloudMetaFor(value, chunks.length))
  if (!await cloudSetOne(tg.CloudStorage, cloudMetaKey(base), meta)) return false
  if (prevMeta && prevMeta.chunks > chunks.length) {
    await cloudRemoveMany(tg.CloudStorage,
      Array.from({ length: prevMeta.chunks - chunks.length },
        (_, i) => cloudChunkKey(base, chunks.length + i)))
  }
  return true
}

/** Remove a chunked document entirely (meta + every chunk). */
export async function cloudRemoveChunked(
  tg: TelegramWebApp | undefined, base: string,
): Promise<void> {
  if (!cloudAvailable(tg)) return
  const meta = parseCloudMeta(await cloudGetOne(tg.CloudStorage, cloudMetaKey(base)))
  const keys = [cloudMetaKey(base)]
  if (meta) {
    for (let i = 0; i < meta.chunks; i++) keys.push(cloudChunkKey(base, i))
  }
  await cloudRemoveMany(tg.CloudStorage, keys)
}
