import { createHmac, timingSafeEqual } from 'node:crypto'

export type TelegramUser = {
  id: number
  first_name?: string
  last_name?: string
  username?: string
  language_code?: string
  is_premium?: boolean
}

export type ValidatedInitData = {
  user: TelegramUser
  authDate: number
  queryId?: string
  startParam?: string
}

export function validateTelegramInitData(
  initData: string,
  botToken: string,
  maxAgeSeconds = 24 * 60 * 60,
  nowSeconds = Math.floor(Date.now() / 1000),
): ValidatedInitData {
  if (!initData || initData.length > 8192) throw new Error('Telegram launch data is missing.')
  const params = new URLSearchParams(initData)
  const hash = params.get('hash')
  if (!hash || !/^[0-9a-f]{64}$/i.test(hash)) throw new Error('Telegram launch data is invalid.')
  params.delete('hash')

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n')
  const secretKey = createHmac('sha256', 'WebAppData').update(botToken).digest()
  const expected = createHmac('sha256', secretKey).update(dataCheckString).digest('hex')
  const receivedBuffer = Buffer.from(hash.toLowerCase(), 'hex')
  const expectedBuffer = Buffer.from(expected, 'hex')
  if (receivedBuffer.length !== expectedBuffer.length || !timingSafeEqual(receivedBuffer, expectedBuffer)) {
    throw new Error('Telegram launch data could not be verified.')
  }

  const authDate = Number(params.get('auth_date'))
  if (!Number.isFinite(authDate) || authDate <= 0) throw new Error('Telegram launch data has no valid auth date.')
  if (nowSeconds - authDate > maxAgeSeconds || authDate - nowSeconds > 300) {
    throw new Error('Telegram launch data has expired. Reopen the Mini App and try again.')
  }

  let user: TelegramUser
  try {
    user = JSON.parse(params.get('user') || '') as TelegramUser
  } catch {
    throw new Error('Telegram launch data does not contain a user.')
  }
  if (!Number.isSafeInteger(user.id) || user.id <= 0) throw new Error('Telegram user ID is invalid.')

  return {
    user,
    authDate,
    queryId: params.get('query_id') || undefined,
    startParam: params.get('start_param') || undefined,
  }
}

type BotApiResponse<T> = {
  ok: boolean
  result?: T
  description?: string
  error_code?: number
}

export class TelegramBotApiError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.name = 'TelegramBotApiError'
    this.status = status
  }
}

export async function callTelegramBotApi<T>(
  botToken: string,
  method: string,
  fields: Record<string, string | number | boolean | undefined>,
  file?: { field: string; filename: string; contentType: string; data: Buffer },
): Promise<T> {
  let body: FormData | string
  let headers: Record<string, string> | undefined
  if (file) {
    const form = new FormData()
    for (const [key, value] of Object.entries(fields)) {
      if (value !== undefined) form.append(key, String(value))
    }
    form.append(file.field, new Blob([new Uint8Array(file.data)], { type: file.contentType }), file.filename)
    body = form
  } else {
    // JSON body: an empty multipart form (e.g. getMe) gets HTTP 400 from
    // Telegram. Complex fields arrive JSON-stringified; parse them back.
    const json: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(fields)) {
      if (value === undefined) continue
      if (typeof value === 'string' && /^[[{]/.test(value.trim())) {
        try { json[key] = JSON.parse(value); continue } catch { /* keep string */ }
      }
      json[key] = value
    }
    body = JSON.stringify(json)
    headers = { 'Content-Type': 'application/json' }
  }

  let response: Response
  try {
    response = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
      method: 'POST',
      body,
      headers,
      signal: AbortSignal.timeout(30_000),
    })
  } catch {
    throw new TelegramBotApiError('Telegram could not be reached. Try publishing again.', 502)
  }

  let payload: BotApiResponse<T>
  try {
    payload = await response.json() as BotApiResponse<T>
  } catch {
    throw new TelegramBotApiError(`Telegram returned an unreadable response (HTTP ${response.status}).`, 502)
  }
  if (!response.ok || !payload.ok || payload.result === undefined) {
    throw new TelegramBotApiError(
      payload.description || 'Telegram rejected the sticker pack request.',
      response.status >= 400 && response.status < 500 ? 422 : 502,
    )
  }
  return payload.result
}

let cachedBot: { tokenSuffix: string; username: string; id: number } | null = null

export async function getBotIdentity(botToken: string): Promise<{ username: string; id: number }> {
  const tokenSuffix = botToken.slice(-8)
  if (cachedBot?.tokenSuffix === tokenSuffix) return cachedBot
  const bot = await callTelegramBotApi<{ id: number; username?: string }>(botToken, 'getMe', {})
  if (!bot.username) throw new TelegramBotApiError('The configured bot does not have a username.', 500)
  cachedBot = { tokenSuffix, username: bot.username, id: bot.id }
  return cachedBot
}

export function stickerSetName(base: string, botUsername: string): string {
  const suffix = `_by_${botUsername}`
  const cleanBase = base
    .replace(new RegExp(`${suffix}$`, 'i'), '')
    .trim()
    .replace(/[^a-zA-Z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
  const prefixed = /^[a-zA-Z]/.test(cleanBase) ? cleanBase : `pack_${cleanBase || 'stickers'}`
  const maxBaseLength = Math.max(1, 64 - suffix.length)
  return `${prefixed.slice(0, maxBaseLength).replace(/_+$/g, '')}${suffix}`
}

export function parseEmojiList(value: unknown): string[] {
  const values = Array.isArray(value)
    ? value.map(String)
    : String(value || '').split(/[\s,]+/).filter(Boolean)
  const expanded: string[] = []
  const SegmenterCtor = (Intl as unknown as { Segmenter?: new (locales?: string, options?: { granularity: string }) => { segment: (input: string) => Iterable<{ segment: string }> } }).Segmenter
  const segmenter = typeof Intl !== 'undefined' && SegmenterCtor
    ? new SegmenterCtor(undefined, { granularity: 'grapheme' })
    : null
  for (const item of values) {
    if (segmenter && [...item].length > 2) {
      for (const part of segmenter.segment(item)) {
        if (/\p{Extended_Pictographic}|\p{Regional_Indicator}|[#*0-9]\uFE0F?\u20E3/u.test(part.segment)) {
          expanded.push(part.segment)
        }
      }
    } else if (item) {
      expanded.push(item)
    }
  }
  const unique = [...new Set(expanded)].slice(0, 20)
  return unique.length ? unique : ['✨']
}

/* ---------- Telegram Stars payments (v8.14.0) ----------
   Official flow (core.telegram.org/bots/payments-stars + Bot API):
   createInvoiceLink (currency XTR, provider_token empty, one
   LabeledPrice) -> WebApp.openInvoice -> pre_checkout_query
   answered within 10s -> successful_payment is the only proof of
   payment; store telegram_payment_charge_id for refundStarPayment.
   Orders are append-only Blob records (one JSON per order at an
   unguessable HMAC path); admin stats aggregate paid orders, so
   there is no shared stats file to race or wipe. */
import { createHash, randomUUID } from 'node:crypto'

export type PaymentOrderStatus = 'pending' | 'paid' | 'refunded'
export type PaymentOrder = {
  id: string
  userId: number
  username?: string
  presetId: string
  presetName: string
  stars: number
  creationHash: string
  status: PaymentOrderStatus
  createdAt: string
  paidAt?: string
  chargeId?: string
  refundedAt?: string
  /** First successful export of the paid creation (v8.14.2):
      bounds token re-issue / re-export to a short grace window. */
  exportedAt?: string
}

/** Professional refund notice to the buyer's bot chat (v8.14.3).
    Preset/stars known for ledger orders; manual direct refunds may
    only know the charge id. */
export function buildRefundReply(refund: {
  userId: number; presetName?: string; stars?: number; chargeId?: string
}): { chat_id: number; text: string } {
  const what = refund.presetName
    ? `your ${refund.presetName} sticker creation`
    : 'your StickerForge payment'
  const amount = refund.stars ? `${refund.stars} Stars` : 'Your Stars'
  return {
    chat_id: refund.userId,
    text: `↩️ Refund processed\n\n` +
      `${amount} for ${what} have been refunded to your Telegram Stars balance.` +
      (refund.chargeId ? `\nTransaction: ${refund.chargeId}` : '') +
      `\n\nNeed help? /paysupport`,
  }
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  const record = value as Record<string, unknown>
  const keys = Object.keys(record).filter(k => record[k] !== undefined).sort()
  return `{${keys.map(k => `${JSON.stringify(k)}:${stableStringify(record[k])}`).join(',')}}`
}

/** Binds a payment to one exact creation (preset + all params). */
export function creationHash(params: unknown): string {
  return createHash('sha256').update(stableStringify(params)).digest('hex')
}

export function newOrderId(): string {
  return `sf_${randomUUID().replace(/-/g, '')}`
}

export function orderBlobPath(orderId: string, botToken: string): string {
  const digest = createHmac('sha256', botToken).update(`order:${orderId}`).digest('hex').slice(0, 40)
  return `stickerforge/orders/${digest}.json`
}

export type OrderStore = {
  get: (pathname: string) => Promise<PaymentOrder | null>
  put: (pathname: string, order: PaymentOrder) => Promise<void>
  list: (prefix: string) => Promise<PaymentOrder[]>
}

let defaultStore: OrderStore | null = null
export function blobOrderStore(): OrderStore {
  if (defaultStore) return defaultStore
  defaultStore = {
    async get(pathname) {
      const { get } = await import('@vercel/blob')
      const result = await get(pathname, {
        access: 'public', useCache: false, abortSignal: AbortSignal.timeout(5000),
      }).catch(() => null)
      if (!result || result.statusCode !== 200 || !result.stream) return null
      try {
        return JSON.parse(await new Response(result.stream).text()) as PaymentOrder
      } catch { return null }
    },
    async put(pathname, order) {
      const { put } = await import('@vercel/blob')
      await put(pathname, JSON.stringify(order), {
        access: 'public', contentType: 'application/json',
        addRandomSuffix: false, allowOverwrite: true, cacheControlMaxAge: 0,
        abortSignal: AbortSignal.timeout(8000),
      })
    },
    async list(prefix) {
      const { list } = await import('@vercel/blob')
      const orders: PaymentOrder[] = []
      let cursor: string | undefined
      for (let page = 0; page < 10; page++) {
        const result = await list({ prefix, cursor, limit: 1000 })
        // Batched: a full page is 1000 blobs; fetching them all in
        // parallel stampedes Blob + the function. 25 at a time.
        const fetched: Array<PaymentOrder | null> = []
        for (let i = 0; i < result.blobs.length; i += 25) {
          fetched.push(...await Promise.all(result.blobs.slice(i, i + 25).map(async blob => {
            try {
              const response = await fetch(blob.url, { signal: AbortSignal.timeout(5000) })
              return response.ok ? await response.json() as PaymentOrder : null
            } catch { return null }
          })))
        }
        orders.push(...fetched.filter((o): o is PaymentOrder => Boolean(o && o.id)))
        if (!result.hasMore || !result.cursor) break
        cursor = result.cursor
      }
      return orders
    },
  }
  return defaultStore
}

export async function saveOrder(order: PaymentOrder, botToken: string, store = blobOrderStore()): Promise<void> {
  await store.put(orderBlobPath(order.id, botToken), order)
}
export async function loadOrder(orderId: string, botToken: string, store = blobOrderStore()): Promise<PaymentOrder | null> {
  if (!/^sf_[0-9a-f]{32}$/.test(orderId)) return null
  const order = await store.get(orderBlobPath(orderId, botToken))
  return order && order.id === orderId ? order : null
}
export async function listOrders(store = blobOrderStore()): Promise<PaymentOrder[]> {
  return store.list('stickerforge/orders/')
}

/* Signed unlock token: issued only after successful_payment (or
   verified paid order on pay-status), bound to user + preset +
   exact creation hash, short-lived. Export/send re-verify the
   paid order server-side, so a forged/replayed token alone and
   the dev key cannot unlock a paid creation. */
export type UnlockClaims = { oid: string; uid: number; pid: string; hash: string; exp: number }
const b64url = (value: string) => Buffer.from(value).toString('base64url')

export function signUnlockToken(claims: UnlockClaims, botToken: string): string {
  const payload = b64url(JSON.stringify(claims))
  const sig = createHmac('sha256', botToken).update(`unlock:${payload}`).digest('base64url')
  return `${payload}.${sig}`
}

export function verifyUnlockToken(
  token: unknown, botToken: string, nowSeconds = Math.floor(Date.now() / 1000),
): UnlockClaims | null {
  if (typeof token !== 'string' || token.length > 1024) return null
  const [payload, sig, extra] = token.split('.')
  if (!payload || !sig || extra) return null
  const expected = createHmac('sha256', botToken).update(`unlock:${payload}`).digest('base64url')
  const a = Buffer.from(sig), b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as UnlockClaims
    if (!claims.oid || !Number.isSafeInteger(claims.uid) || !claims.pid
      || !/^[0-9a-f]{64}$/.test(claims.hash) || claims.exp < nowSeconds) return null
    return claims
  } catch { return null }
}

export function unlockTokenForOrder(order: PaymentOrder, botToken: string, ttlSeconds = 3600): string {
  return signUnlockToken({
    oid: order.id, uid: order.userId, pid: order.presetId,
    hash: order.creationHash, exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  }, botToken)
}

/** createInvoiceLink params for Stars: XTR, empty provider_token,
    exactly one price, payload = our pending order id. */
export function starsInvoiceParams(order: PaymentOrder): Record<string, string | number> {
  return {
    title: `${order.presetName} sticker creation`.slice(0, 32),
    description: `One-time payment to create this ${order.presetName} sticker. Check your design carefully before paying — each creation is paid separately.`.slice(0, 255),
    payload: order.id,
    provider_token: '',
    currency: 'XTR',
    prices: JSON.stringify([{ label: order.presetName.slice(0, 32), amount: order.stars }]),
  }
}

export type PreCheckoutQuery = {
  id: string
  from?: { id?: number }
  currency?: string
  total_amount?: number
  invoice_payload?: string
}

/** Validate against our own order only (fast, no slow lookups
    beyond the order record) — Telegram cancels after 10 seconds. */
export function validatePreCheckout(
  order: PaymentOrder | null, query: PreCheckoutQuery,
): { ok: true } | { ok: false; error: string } {
  if (!order) return { ok: false, error: 'This order was not found. Please start the payment again from StickerForge.' }
  if (order.status === 'paid') return { ok: false, error: 'This creation is already paid for.' }
  if (order.status === 'refunded') return { ok: false, error: 'This order was refunded. Please start a new payment.' }
  if (query.from?.id !== order.userId) return { ok: false, error: 'This invoice belongs to another user.' }
  if (query.currency !== 'XTR' || query.total_amount !== order.stars) {
    return { ok: false, error: 'The payment amount does not match this order.' }
  }
  return { ok: true }
}

export type SuccessfulPayment = {
  currency?: string
  total_amount?: number
  invoice_payload?: string
  telegram_payment_charge_id?: string
}

/** Exactly-once grant: a redelivered successful_payment with the
    same charge id is a no-op; a different charge for a paid order
    is flagged so the caller can refund the duplicate. */
export function applySuccessfulPayment(
  order: PaymentOrder, payment: SuccessfulPayment, userId: number,
): { order: PaymentOrder; changed: boolean; duplicateCharge?: string } {
  if (payment.currency !== 'XTR' || payment.total_amount !== order.stars
    || userId !== order.userId || !payment.telegram_payment_charge_id) {
    return { order, changed: false, duplicateCharge: payment.telegram_payment_charge_id }
  }
  if (order.status === 'paid') {
    return order.chargeId === payment.telegram_payment_charge_id
      ? { order, changed: false }
      : { order, changed: false, duplicateCharge: payment.telegram_payment_charge_id }
  }
  if (order.status === 'refunded') {
    return { order, changed: false, duplicateCharge: payment.telegram_payment_charge_id }
  }
  return {
    order: {
      ...order, status: 'paid',
      paidAt: new Date().toISOString(),
      chargeId: payment.telegram_payment_charge_id,
    },
    changed: true,
  }
}
