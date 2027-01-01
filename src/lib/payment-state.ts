import type { TelegramWebApp } from './telegram.js'

/* Paid-creation restore (v8.14.4).
   Bug: pay -> minimise the Mini App -> reopen -> asked to pay again.
   Minimising can reload the WebView (Telegram lifecycle: the app
   gets `deactivated`, and a later `activated` may be a fresh page),
   so the in-memory unlock token and the exact design were lost
   even though the server order was paid.
   Fix: persist the pending/paid order + exact design locally
   (localStorage, can hold a logo SVG) and a small pointer in
   Telegram CloudStorage (per user/bot, 4096-char values — order id
   + design fingerprint only). On editor mount / focus /
   `activated`, restore the design and re-check pay-status; the
   server re-issues the unlock token only for a verified paid,
   unconsumed order, so a stored record alone unlocks nothing. */

export type PaidCreationRecord = {
  v: 1
  presetId: string
  orderId: string
  userId?: number
  /** Exact client creation signature the payment was made for. */
  signature: string
  /** Editor design params, to restore the exact paid design. */
  design: Record<string, unknown>
  savedAt: number
}

export type PaidCreationPointer = {
  v: 1
  presetId: string
  orderId: string
  /** Fingerprint of the signature (CloudStorage value limit). */
  fingerprint: string
  savedAt: number
}

export const PAID_CLOUD_KEY = 'sf-paid-v1'
/** A paid-but-not-created order stays restorable this long. */
export const PAID_RECORD_TTL_MS = 7 * 24 * 60 * 60 * 1000

export const paidLocalKey = (presetId: string, userId?: number) => `sf-paid-creation:${presetId}:${userId ?? 'dev'}`

/** Small non-crypto fingerprint — match check only, never security.
    The server creation hash + order record are the real binding. */
export function designFingerprint(signature: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < signature.length; i++) {
    const c = signature.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193)
    h2 = Math.imul(h2 + c, 0x85ebca6b)
  }
  return `${(h1 >>> 0).toString(16)}-${(h2 >>> 0).toString(16)}-${signature.length}`
}

type LocalStore = {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

function localStore(): LocalStore | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

export function parsePaidRecord(
  raw: string | null | undefined,
  presetId: string,
  userId?: number,
  now = Date.now(),
): PaidCreationRecord | null {
  if (!raw) return null
  try {
    const r = JSON.parse(raw) as Partial<PaidCreationRecord>
    if (r.v !== 1 || r.presetId !== presetId || typeof r.orderId !== 'string'
      || !/^sf_[0-9a-f]{32}$/.test(r.orderId)
      || typeof r.signature !== 'string' || !r.signature
      || !r.design || typeof r.design !== 'object'
      || typeof r.savedAt !== 'number' || now - r.savedAt > PAID_RECORD_TTL_MS) return null
    // localStorage is shared by every account in this WebView:
    // another user's paid design must never restore here.
    if (userId && r.userId && r.userId !== userId) return null
    return r as PaidCreationRecord
  } catch {
    return null
  }
}

export function readPaidRecord(
  presetId: string,
  userId?: number,
  store: LocalStore | null = localStore(),
): PaidCreationRecord | null {
  try {
    return parsePaidRecord(store?.getItem(paidLocalKey(presetId, userId)), presetId, userId)
  } catch {
    return null
  }
}

export function savePaidRecord(
  tg: TelegramWebApp | undefined,
  record: PaidCreationRecord,
  store: LocalStore | null = localStore(),
): void {
  try { store?.setItem(paidLocalKey(record.presetId, record.userId), JSON.stringify(record)) } catch { /* quota */ }
  if (tg?.initData && tg.CloudStorage) {
    const pointer: PaidCreationPointer = {
      v: 1, presetId: record.presetId, orderId: record.orderId,
      fingerprint: designFingerprint(record.signature), savedAt: record.savedAt,
    }
    try { tg.CloudStorage.setItem(PAID_CLOUD_KEY, JSON.stringify(pointer)) } catch { /* local kept */ }
  }
}

export function clearPaidRecord(
  tg: TelegramWebApp | undefined,
  presetId: string,
  userId?: number,
  store: LocalStore | null = localStore(),
): void {
  try { store?.removeItem(paidLocalKey(presetId, userId)) } catch { /* optional */ }
  if (tg?.initData && tg.CloudStorage?.removeItem) {
    try { tg.CloudStorage.removeItem(PAID_CLOUD_KEY) } catch { /* optional */ }
  }
}

/** CloudStorage pointer (cross-device / cleared localStorage).
    Without the local design it can only unlock when the current
    design fingerprint matches — it never restores a design alone. */
export function loadPaidPointer(
  tg: TelegramWebApp | undefined,
): Promise<PaidCreationPointer | null> {
  if (!tg?.initData || !tg.CloudStorage) return Promise.resolve(null)
  return new Promise(resolve => {
    let done = false
    const finish = (value: PaidCreationPointer | null) => {
      if (!done) { done = true; resolve(value) }
    }
    const timer = setTimeout(() => finish(null), 1500)
    try {
      tg.CloudStorage!.getItem(PAID_CLOUD_KEY, (error, value) => {
        clearTimeout(timer)
        if (error || !value) return finish(null)
        try {
          const p = JSON.parse(value) as Partial<PaidCreationPointer>
          finish(p.v === 1 && typeof p.presetId === 'string'
            && typeof p.orderId === 'string' && /^sf_[0-9a-f]{32}$/.test(p.orderId)
            && typeof p.fingerprint === 'string'
            && typeof p.savedAt === 'number'
            && Date.now() - p.savedAt <= PAID_RECORD_TTL_MS
            ? p as PaidCreationPointer : null)
        } catch { finish(null) }
      })
    } catch {
      clearTimeout(timer)
      finish(null)
    }
  })
}
