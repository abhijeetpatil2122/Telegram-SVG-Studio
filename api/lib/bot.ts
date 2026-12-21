import { timingSafeEqual } from 'node:crypto'

/* Pure helpers for the @TgsForgeBot webhook + send-to-chat endpoints.
   Kept side-effect free so they are unit-testable without Telegram. */

export const DEFAULT_MINIAPP_URL =
  'https://telegram-svg-studi-git-e094e3-abhijeet-patils-projects-bb458b96.vercel.app'
export const DEFAULT_BOT_USERNAME = 'TgsForgeBot'
export const MAX_SEND_BYTES = 3.5 * 1024 * 1024

export function miniAppUrl(env: Record<string, string | undefined> = process.env): string {
  const url = env.MINIAPP_URL?.trim()
  return url && /^https:\/\//.test(url) ? url : DEFAULT_MINIAPP_URL
}

export function verifyWebhookSecret(
  headerValue: string | string[] | undefined,
  secret: string | undefined,
): boolean {
  if (!secret) return true
  const received = Array.isArray(headerValue) ? headerValue[0] : headerValue
  if (!received) return false
  const a = Buffer.from(received)
  const b = Buffer.from(secret)
  return a.length === b.length && timingSafeEqual(a, b)
}

type TelegramUpdate = {
  message?: { chat?: { id?: number }; text?: string; from?: { first_name?: string } }
  edited_message?: { chat?: { id?: number }; text?: string }
  callback_query?: { message?: { chat?: { id?: number } } }
}

export type StartReply = {
  chat_id: number
  text: string
  reply_markup: string
}

/** /start (and any message) gets the welcome + Mini App button. */
export function buildStartReply(update: unknown, url: string): StartReply | null {
  const u = (update || {}) as TelegramUpdate
  const chatId = u.message?.chat?.id ?? u.edited_message?.chat?.id ?? u.callback_query?.message?.chat?.id
  if (!Number.isSafeInteger(chatId)) return null
  const name = u.message?.from?.first_name?.trim()
  return {
    chat_id: chatId as number,
    text:
      `👋 ${name ? `Hi ${name}! ` : ''}Welcome to StickerForge.\n\n` +
      'Make animated text stickers, convert images and SVG into Telegram stickers and custom emoji — ' +
      'then send them straight to this chat.\n\nTap below to open the studio.',
    reply_markup: JSON.stringify({
      inline_keyboard: [[{ text: '✨ Open StickerForge', web_app: { url } }]],
    }),
  }
}

const SEND_TYPES: Record<string, { mime: string; method: 'sendSticker' | 'sendDocument'; field: string }> = {
  '.webm': { mime: 'video/webm', method: 'sendSticker', field: 'sticker' },
  '.tgs': { mime: 'application/x-tgsticker', method: 'sendSticker', field: 'sticker' },
  '.webp': { mime: 'image/webp', method: 'sendSticker', field: 'sticker' },
  '.png': { mime: 'image/png', method: 'sendDocument', field: 'document' },
  '.svg': { mime: 'image/svg+xml', method: 'sendDocument', field: 'document' },
  '.jpg': { mime: 'image/jpeg', method: 'sendDocument', field: 'document' },
  '.jpeg': { mime: 'image/jpeg', method: 'sendDocument', field: 'document' },
}

export function sendTarget(filename: string): { mime: string; method: 'sendSticker' | 'sendDocument'; field: string } | null {
  const ext = filename.slice(filename.lastIndexOf('.')).toLowerCase()
  return SEND_TYPES[ext] || null
}

export function sanitizeFilename(value: unknown): string {
  const name = String(value || 'sticker.webm').replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, 80)
  return name.includes('.') ? name : `${name}.webm`
}

export type SendRequest = {
  initData: string
  filename: string
  mime: string
  dataBase64?: string
  blobUrl?: string
}

export function parseSendRequest(body: unknown): SendRequest {
  const b = (body || {}) as Record<string, unknown>
  const initData = String(b.initData || '')
  if (!initData) throw new Error('Open StickerForge inside Telegram to send to chat.')
  const filename = sanitizeFilename(b.filename)
  const target = sendTarget(filename)
  if (!target) throw new Error('That file type cannot be sent to chat.')
  const dataBase64 = typeof b.dataBase64 === 'string' && b.dataBase64 ? b.dataBase64 : undefined
  const blobUrl = typeof b.blobUrl === 'string' && b.blobUrl ? b.blobUrl : undefined
  if (!dataBase64 && !blobUrl) throw new Error('No sticker data was provided.')
  if (dataBase64 && dataBase64.length > Math.ceil(MAX_SEND_BYTES * 1.4)) {
    throw new Error('That sticker is too large to send.')
  }
  if (blobUrl) {
    let parsed: URL
    try { parsed = new URL(blobUrl) } catch { throw new Error('Invalid file URL.') }
    if (parsed.protocol !== 'https:' || !parsed.hostname.endsWith('.public.blob.vercel-storage.com')) {
      throw new Error('Only StickerForge-hosted files can be sent by URL.')
    }
  }
  return { initData, filename, mime: target.mime, dataBase64, blobUrl }
}
