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
