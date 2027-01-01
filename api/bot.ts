import { timingSafeEqual } from 'node:crypto'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import {
  applySuccessfulPayment, buildRefundReply, callTelegramBotApi, loadOrder, saveOrder,
  validatePreCheckout, validateTelegramInitData,
  type PaymentOrder, type PreCheckoutQuery, type SuccessfulPayment,
} from './lib/telegram.js'
import { ownerCreatesFree, paidUnlockValid, presetPaidLocked } from './preset.js'

/* Single bot endpoint, consolidated to stay within the Vercel Hobby
   12 serverless function limit (formerly api/bot.ts + api/send.ts +
   api/lib/bot.ts):
     GET  /api/bot              bot status
     POST /api/bot              Telegram webhook
     POST /api/bot?action=send  send a made sticker to the user's chat
   The bot token lives only in Vercel env (TELEGRAM_BOT_TOKEN). */

/* Pure helpers for the @TgsForgeBot webhook + send-to-chat routes.
   Inlined into this file (formerly api/lib/bot.ts) so the deployment
   stays within the Vercel Hobby 12 serverless function limit.
   Kept side-effect free so they are unit-testable without Telegram. */

export const DEFAULT_MINIAPP_URL = 'https://telegram-svg-studio.vercel.app'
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
  if (!secret) return false // fail closed: webhook secret is required pre-public
  const received = Array.isArray(headerValue) ? headerValue[0] : headerValue
  if (!received) return false
  const a = Buffer.from(received)
  const b = Buffer.from(secret)
  return a.length === b.length && timingSafeEqual(a, b)
}

type TelegramUpdate = {
  pre_checkout_query?: PreCheckoutQuery
  message?: {
    chat?: { id?: number }; text?: string
    from?: { id?: number; first_name?: string; username?: string }
    successful_payment?: SuccessfulPayment
  }
  edited_message?: { chat?: { id?: number }; text?: string }
  callback_query?: { message?: { chat?: { id?: number } } }
}

export type StartReply = {
  chat_id: number
  text: string
  reply_markup: string
}

/** Only /start, /create, /help get a reply; all other messages are ignored. */
export const BOT_COMMANDS = [
  { command: 'start', description: 'Open StickerForge' },
  { command: 'create', description: 'Create a preset TGS sticker' },
  { command: 'help', description: 'How StickerForge works' },
  { command: 'terms', description: 'Terms for paid creations' },
  { command: 'support', description: 'Get support' },
  { command: 'paysupport', description: 'Payment support and refunds' },
]

export function buildStartReply(update: unknown, url: string): StartReply | null {
  const u = (update || {}) as TelegramUpdate
  const chatId = u.message?.chat?.id ?? u.edited_message?.chat?.id ?? u.callback_query?.message?.chat?.id
  if (!Number.isSafeInteger(chatId)) return null
  const name = u.message?.from?.first_name?.trim()
  const command = (u.message?.text || '').trim().split(/\s+/)[0].replace(/@\w+$/, '').toLowerCase()
  if (!['/start', '/create', '/help', '/terms', '/support', '/paysupport'].includes(command)) return null
  const text = command === '/terms'
    ? '📜 StickerForge terms\n\nPaid presets are charged in Telegram Stars per creation. ' +
      'Preview is free; Make, Send and Download unlock for that exact creation after payment. ' +
      'Check your design carefully before paying — a changed design is a new creation. ' +
      'For payment problems use /paysupport.'
    : command === '/support' || command === '/paysupport'
      ? '🛟 StickerForge support\n\nFor payment issues, refunds or a paid creation that did not unlock, ' +
        'contact @ReligiousKid or @Para0x with your payment date and preset name. ' +
        'Telegram support cannot help with purchases made via this bot.'
      : command === '/help'
    ? '🛠 How StickerForge works\n\n' +
      '1. Open the studio below and pick a preset animation (ducks, Pepe, badge, flag, cube and more).\n' +
      '2. Add your text or logo, choose a font (or upload your own), colours and size.\n' +
      '3. Tap Make, then Send to chat — your TGS sticker arrives right here.\n\n' +
      'You can also convert PNG to SVG and SVG to TGS inside the studio.'
    : command === '/create'
      ? '🎨 Let’s create. Pick a preset animation, drop in your text or logo, and make a TGS sticker in seconds.'
      : `👋 ${name ? `Hi ${name}! ` : ''}Welcome to StickerForge.\n\n` +
        'Preset animated TGS stickers with your text or logo inside — plus PNG to SVG and SVG to TGS conversion. ' +
        'Made stickers are sent straight to this chat.\n\nTap below to open the studio.'
  return {
    chat_id: chatId as number,
    text,
    reply_markup: JSON.stringify({
      inline_keyboard: [[{ text: '✨ Open StickerForge', web_app: { url } }]],
    }),
  }
}

/** Nice, simple payment confirmation (v8.14.2): sent once, only on
    the successful_payment grant — never on a redelivery. */
export function buildPaymentReply(order: PaymentOrder): { chat_id: number; text: string } {
  return {
    chat_id: order.userId,
    text: `⭐ Payment successful\n\n` +
      `You paid ${order.stars} Stars for a ${order.presetName} sticker creation.\n` +
      `Open StickerForge and tap Create TGS sticker to make it.\n\n` +
      `Need help? /paysupport`,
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
  presetId?: string
  unlockToken?: string
  creationParams?: Record<string, unknown>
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
  return {
    initData, filename, mime: target.mime, dataBase64, blobUrl,
    presetId: typeof b.presetId === 'string' ? b.presetId : undefined,
    unlockToken: typeof b.unlockToken === 'string' ? b.unlockToken : undefined,
    creationParams: b.creationParams && typeof b.creationParams === 'object'
      ? b.creationParams as Record<string, unknown> : undefined,
  }
}

/* Send a made sticker straight to the user's chat with @TgsForgeBot.
   POST { initData, filename, mime?, dataBase64 | blobUrl }
   initData is HMAC-validated against TELEGRAM_BOT_TOKEN; the sticker
   goes to the user id inside it — never to an id the client claims. */
async function handleSend(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST to send a sticker to chat.' })
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim()
  if (!botToken) {
    return res.status(503).json({ error: 'Send to chat is not connected yet — the bot token still needs to be added in Vercel.' })
  }
  try {
    const request = parseSendRequest(req.body)
    const validated = validateTelegramInitData(request.initData, botToken)
    const { user } = validated
    // Paid creation lock on send too: a paid preset file can only
    // be sent with the unlock token for that exact creation
    // (owner admin exempt). Filename fallback catches old clients.
    // Only editor sends carry presetId; re-sending an already-made
    // Inventory file to your own chat is not a new creation.
    const sendPresetId = request.presetId || ''
    if (sendPresetId && !(await ownerCreatesFree(user.id)) && await presetPaidLocked(sendPresetId)) {
      const ok = request.creationParams
        ? await paidUnlockValid(
            { ...request.creationParams, presetId: sendPresetId, unlockToken: request.unlockToken } as never,
            validated, sendPresetId)
        : false
      if (!ok) {
        return res.status(402).json({ error: 'This paid creation is locked. Pay for this creation in StickerForge first.' })
      }
    }
    let data: Buffer
    if (request.dataBase64) {
      data = Buffer.from(request.dataBase64, 'base64')
    } else {
      const fetched = await fetch(request.blobUrl as string, { signal: AbortSignal.timeout(20_000) })
      if (!fetched.ok) throw new Error('The hosted sticker could not be fetched.')
      data = Buffer.from(await fetched.arrayBuffer())
    }
    if (!data.length) throw new Error('That sticker file is empty.')
    if (data.byteLength > MAX_SEND_BYTES) throw new Error('That sticker is too large to send.')
    const target = sendTarget(request.filename)
    if (!target) throw new Error('That file type cannot be sent to chat.')
    const file = { field: target.field, filename: request.filename, contentType: target.mime, data }
    try {
      await callTelegramBotApi(botToken, target.method, { chat_id: user.id }, file)
    } catch (error) {
      if (target.method !== 'sendSticker') throw error
      // e.g. WebM without VP9 alpha / oversize: still deliver the file.
      await callTelegramBotApi(botToken, 'sendDocument',
        { chat_id: user.id, caption: 'Your StickerForge sticker' },
        { ...file, field: 'document' })
      return res.status(200).json({ ok: true, deliveredAs: 'document' })
    }
    return res.status(200).json({ ok: true, deliveredAs: target.method === 'sendSticker' ? 'sticker' : 'document' })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Send to chat failed.'
    const status = /launch data|inside Telegram/i.test(message) ? 401
      : /too large/i.test(message) ? 413
      : /cannot be sent|No sticker|Invalid|Only StickerForge/i.test(message) ? 422 : 502
    return res.status(status).json({ error: message })
  }
}

/* @TgsForgeBot webhook (POST /api/bot, no action). Only
   /start, /create, /help reply (welcome + "Open StickerForge" button);
   every other message is ignored so the bot never spams the chat. The bot token
   lives only in Vercel env (TELEGRAM_BOT_TOKEN); never hardcode it.
   Setup (once, after adding the token + redeploying):
     setWebhook  url=https://<deployment>/api/bot  secret_token=<TELEGRAM_WEBHOOK_SECRET>
     setChatMenuButton  menu_button={"type":"web_app","text":"StickerForge","web_app":{"url":"<MINIAPP_URL>"}}
   See README "Bot (@TgsForgeBot)". */
async function handleWebhook(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  const configured = Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim())
  if (req.method === 'GET') {
    return res.status(200).json({
      ok: true, app: 'StickerForge bot', configured,
      botUsername: process.env.TELEGRAM_BOT_USERNAME || 'TgsForgeBot',
      miniAppUrl: miniAppUrl(),
    })
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST for Telegram updates.' })
  if (!verifyWebhookSecret(req.headers['x-telegram-bot-api-secret-token'], process.env.TELEGRAM_WEBHOOK_SECRET)) {
    return res.status(401).json({ error: 'Invalid webhook secret.' })
  }
  // Always 200 for updates so Telegram does not retry-storm us.
  if (!configured) return res.status(200).json({ ok: true, configured: false })
  try {
    const token = (process.env.TELEGRAM_BOT_TOKEN as string).trim()
    const update = (req.body || {}) as TelegramUpdate
    if (update.pre_checkout_query) {
      // Answer within 10 seconds, validated against our order only.
      const query = update.pre_checkout_query
      const order = query.invoice_payload
        ? await loadOrder(query.invoice_payload, token).catch(() => null) : null
      const verdict = validatePreCheckout(order, query)
      await callTelegramBotApi(token, 'answerPreCheckoutQuery', verdict.ok
        ? { pre_checkout_query_id: query.id, ok: true }
        : { pre_checkout_query_id: query.id, ok: false, error_message: verdict.error })
      return res.status(200).json({ ok: true, configured: true })
    }
    const payment = update.message?.successful_payment
    if (payment?.invoice_payload && update.message?.from?.id) {
      // successful_payment is the only proof of payment; grant
      // exactly once keyed on telegram_payment_charge_id.
      const order = await loadOrder(payment.invoice_payload, token).catch(() => null)
      if (order) {
        const result = applySuccessfulPayment(order, payment, update.message.from.id)
        if (result.changed) {
          await saveOrder(result.order, token)
          const confirmation = buildPaymentReply(result.order)
          await callTelegramBotApi(token, 'sendMessage', confirmation).catch(() => undefined)
        }
        else if (result.duplicateCharge) {
          // Duplicate/mismatched charge: refund it, never double-grant.
          const refundedDuplicate = await callTelegramBotApi(token, 'refundStarPayment', {
            user_id: update.message.from.id,
            telegram_payment_charge_id: result.duplicateCharge,
          }).then(() => true).catch(() => false)
          if (refundedDuplicate) {
            await callTelegramBotApi(token, 'sendMessage', buildRefundReply({
              userId: update.message.from.id, presetName: order.presetName,
              stars: payment.total_amount, chargeId: result.duplicateCharge,
            })).catch(() => undefined)
          }
        }
      } else if (payment.telegram_payment_charge_id) {
        const refundedUnknown = await callTelegramBotApi(token, 'refundStarPayment', {
          user_id: update.message.from.id,
          telegram_payment_charge_id: payment.telegram_payment_charge_id,
        }).then(() => true).catch(() => false)
        if (refundedUnknown) {
          await callTelegramBotApi(token, 'sendMessage', buildRefundReply({
            userId: update.message.from.id, stars: payment.total_amount,
            chargeId: payment.telegram_payment_charge_id,
          })).catch(() => undefined)
        }
      }
      return res.status(200).json({ ok: true, configured: true })
    }
    const reply = buildStartReply(req.body, miniAppUrl())
    if (reply) {
      await callTelegramBotApi((process.env.TELEGRAM_BOT_TOKEN as string).trim(), 'sendMessage', {
        chat_id: reply.chat_id,
        text: reply.text,
        reply_markup: reply.reply_markup,
      })
    }
  } catch (error) {
    console.error('Bot webhook failed', error instanceof Error ? error.message : error)
  }
  return res.status(200).json({ ok: true, configured: true })
}

function requestAction(req: VercelRequest): string | undefined {
  const raw = req.query?.action
  if (Array.isArray(raw)) return raw[0]
  if (typeof raw === 'string') return raw
  const query = req.url?.split('?')[1]
  return query ? new URLSearchParams(query).get('action') ?? undefined : undefined
}

/* Self-setup: POST /api/bot?action=setup points the webhook and menu
   button at this deployment. Requires the webhook secret header
   (x-setup-secret) matching TELEGRAM_WEBHOOK_SECRET — unauthenticated
   setup could drop pending payment updates. */
async function handleSetup(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST to run bot setup.' })
  if (!verifyWebhookSecret(req.headers['x-setup-secret'], process.env.TELEGRAM_WEBHOOK_SECRET?.trim())) {
    return res.status(401).json({ ok: false, error: 'Setup requires the webhook secret header.' })
  }
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
  if (!token) return res.status(503).json({ ok: false, configured: false, error: 'TELEGRAM_BOT_TOKEN is not set.' })
  if (!/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(token)) {
    return res.status(503).json({ ok: false, configured: true, tokenFormatValid: false, error: 'TELEGRAM_BOT_TOKEN does not look like a BotFather token (expected 123456:ABC...). Re-copy it in Vercel env.' })
  }
  const url = miniAppUrl()
  let step = 'getMe'
  try {
    const me = await callTelegramBotApi<{ id: number; username?: string }>(token, 'getMe', {})
    step='setWebhook'
    const webhook = await callTelegramBotApi(token, 'setWebhook', {
      url: `${url}/api/bot`,
      secret_token: process.env.TELEGRAM_WEBHOOK_SECRET || undefined,
      allowed_updates: JSON.stringify(['message', 'callback_query', 'pre_checkout_query']),
      drop_pending_updates: false,
    })
    step='setChatMenuButton'
    const menuButton = await callTelegramBotApi(token, 'setChatMenuButton', {
      menu_button: JSON.stringify({ type: 'web_app', text: 'StickerForge', web_app: { url } }),
    })
    step='setMyCommands'
    const commands = await callTelegramBotApi(token, 'setMyCommands', {
      commands: JSON.stringify(BOT_COMMANDS),
    })
    return res.status(200).json({ ok: true, configured: true, botUsername: me.username, miniAppUrl: url, webhook, menuButton, commands })
  } catch (error) {
    return res.status(502).json({ ok: false, configured: true, error: `${step}: ${error instanceof Error ? error.message : 'Bot setup failed.'}` })
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Send-to-chat keeps its own handler (and its 405 message for non-POST);
  // GET stays the bot status route even with ?action=send.
  if (requestAction(req) === 'send' && req.method !== 'GET') return handleSend(req, res)
  if (requestAction(req) === 'setup') return handleSetup(req, res)
  return handleWebhook(req, res)
}
