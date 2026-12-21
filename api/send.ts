import type { VercelRequest, VercelResponse } from '@vercel/node'
import { MAX_SEND_BYTES, parseSendRequest, sendTarget } from './lib/bot.js'
import { callTelegramBotApi, validateTelegramInitData } from './lib/telegram.js'

/* Send a made sticker straight to the user's chat with @TgsForgeBot.
   POST { initData, filename, mime?, dataBase64 | blobUrl }
   initData is HMAC-validated against TELEGRAM_BOT_TOKEN; the sticker
   goes to the user id inside it — never to an id the client claims. */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST to send a sticker to chat.' })
  const botToken = process.env.TELEGRAM_BOT_TOKEN
  if (!botToken) {
    return res.status(503).json({ error: 'Send to chat is not connected yet — the bot token still needs to be added in Vercel.' })
  }
  try {
    const request = parseSendRequest(req.body)
    const { user } = validateTelegramInitData(request.initData, botToken)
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
