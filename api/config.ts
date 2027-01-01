import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getBotIdentity } from './lib/telegram.js'
import { DEFAULT_BOT_USERNAME, miniAppUrl } from './bot.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET') return res.status(405).json({ error: 'Use GET to read app configuration.' })
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim()
  let botUsername: string = process.env.TELEGRAM_BOT_USERNAME || DEFAULT_BOT_USERNAME
  if (botToken && !process.env.TELEGRAM_BOT_USERNAME) {
    try {
      botUsername = (await getBotIdentity(botToken)).username
    } catch {
      botUsername = DEFAULT_BOT_USERNAME
    }
  }
  return res.status(200).json({
    app: 'StickerForge',
    version: '8.14.10',
    publishConfigured: Boolean(botToken),
    sendConfigured: Boolean(botToken),
    miniAppUrl: miniAppUrl(),
    botUsername,
    limits: {
      inputBytes: 4 * 1024 * 1024,
      tgsBytes: 64 * 1024,
      staticBytes: 512 * 1024,
      canvas: 512,
      emojiCanvas: 100,
      fps: 60,
      maxDurationSeconds: 3,
    },
  })
}
