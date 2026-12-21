import type { VercelRequest, VercelResponse } from '@vercel/node'
import { buildStartReply, miniAppUrl, verifyWebhookSecret } from './lib/bot.js'
import { callTelegramBotApi } from './lib/telegram.js'

/* @TgsForgeBot webhook. /start (and any message) replies with the
   welcome text + "Open StickerForge" Mini App button. The bot token
   lives only in Vercel env (TELEGRAM_BOT_TOKEN); never hardcode it.
   Setup (once, after adding the token + redeploying):
     setWebhook  url=https://<deployment>/api/bot  secret_token=<TELEGRAM_WEBHOOK_SECRET>
     setChatMenuButton  menu_button={"type":"web_app","text":"Open StickerForge","web_app":{"url":"<MINIAPP_URL>"}}
   See README "Bot (@TgsForgeBot)". */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  const configured = Boolean(process.env.TELEGRAM_BOT_TOKEN)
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
    const reply = buildStartReply(req.body, miniAppUrl())
    if (reply) {
      await callTelegramBotApi(process.env.TELEGRAM_BOT_TOKEN as string, 'sendMessage', {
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
