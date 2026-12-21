import type { VercelRequest, VercelResponse } from '@vercel/node'
import {
  callTelegramBotApi,
  getBotIdentity,
  parseEmojiList,
  stickerSetName,
  TelegramBotApiError,
  validateTelegramInitData,
} from './lib/telegram.js'
import { validateTelegramTgsBuffer } from './lib/sticker.js'

export const config = { maxDuration: 60 }

type PublishItem = {
  filename?: string
  dataBase64?: string
  emoji?: string | string[]
  keywords?: string | string[]
}

type PublishBody = {
  initData?: string
  mode?: 'create' | 'add'
  type?: 'regular' | 'custom_emoji'
  format?: 'animated' | 'static'
  title?: string
  shortName?: string
  existingName?: string
  needsRepainting?: boolean
  items?: PublishItem[]
}

function cleanKeywords(value: string | string[] | undefined): string[] {
  const values = Array.isArray(value) ? value : String(value || '').split(/[\s,]+/)
  return [...new Set(values.map(item => item.trim().slice(0, 64)).filter(Boolean))].slice(0, 20)
}

function decodeItem(item: PublishItem, format: 'animated' | 'static', index: number) {
  if (!item.dataBase64 || item.dataBase64.length > 1_500_000) {
    throw new Error(`Sticker ${index + 1} is missing or too large to publish.`)
  }
  const data = Buffer.from(item.dataBase64, 'base64')
  if (!data.length) throw new Error(`Sticker ${index + 1} is empty.`)
  if (format === 'animated') {
    validateTelegramTgsBuffer(data)
    return {
      data,
      filename: `sticker-${index + 1}.tgs`,
      contentType: 'application/x-tgsticker',
    }
  }
  const isWebp = data.length > 12 && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP'
  const isPng = data.length > 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  if (!isWebp && !isPng) throw new Error(`Sticker ${index + 1} must be a static PNG or WebP file.`)
  if (data.byteLength > 512 * 1024) throw new Error(`Sticker ${index + 1} exceeds Telegram’s 512 KB static limit.`)
  return {
    data,
    filename: `sticker-${index + 1}.${isWebp ? 'webp' : 'png'}`,
    contentType: isWebp ? 'image/webp' : 'image/png',
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST to publish a sticker pack.' })

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim()
  if (!botToken) {
    return res.status(503).json({
      error: 'Pack publishing is not configured yet. Add TELEGRAM_BOT_TOKEN to the Vercel project environment variables.',
      code: 'bot_not_configured',
    })
  }

  try {
    const body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}) as PublishBody
    const { user } = validateTelegramInitData(String(body.initData || ''), botToken)
    const mode = body.mode === 'add' ? 'add' : 'create'
    const type = body.type === 'custom_emoji' ? 'custom_emoji' : 'regular'
    const format = body.format === 'static' ? 'static' : 'animated'
    const items = Array.isArray(body.items) ? body.items.slice(0, 50) : []
    if (!items.length) return res.status(400).json({ error: 'Create at least one sticker before publishing.' })
    if (mode === 'add' && items.length > 20) {
      return res.status(400).json({ error: 'Add at most 20 stickers at a time to an existing pack.' })
    }

    const bot = await getBotIdentity(botToken)
    const title = String(body.title || '').trim().slice(0, 64)
    const name = mode === 'add'
      ? String(body.existingName || '').trim()
      : stickerSetName(String(body.shortName || title || 'sticker_pack'), bot.username)
    if (mode === 'create' && !title) return res.status(400).json({ error: 'Enter a pack title.' })
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(name) || name.includes('__')) {
      return res.status(400).json({ error: 'The pack short name is invalid.' })
    }
    if (mode === 'create' && !name.toLowerCase().endsWith(`_by_${bot.username.toLowerCase()}`)) {
      return res.status(400).json({ error: 'The pack short name could not be prepared for this bot.' })
    }

    const uploaded: Array<{
      fileId: string
      emojiList: string[]
      keywords: string[]
    }> = []

    for (let index = 0; index < items.length; index++) {
      const item = items[index]
      const decoded = decodeItem(item, format, index)
      const emojiList = parseEmojiList(item.emoji)
      if (!emojiList.length) throw new Error(`Choose at least one emoji for sticker ${index + 1}.`)
      const uploadedFile = await callTelegramBotApi<{ file_id: string }>(
        botToken,
        'uploadStickerFile',
        { user_id: user.id, sticker_format: format },
        { field: 'sticker', ...decoded },
      )
      uploaded.push({
        fileId: uploadedFile.file_id,
        emojiList,
        keywords: cleanKeywords(item.keywords),
      })
    }

    if (mode === 'create') {
      await callTelegramBotApi<boolean>(botToken, 'createNewStickerSet', {
        user_id: user.id,
        name,
        title,
        sticker_type: type,
        sticker_format: format,
        needs_repainting: type === 'custom_emoji' && body.needsRepainting ? true : undefined,
        stickers: JSON.stringify(uploaded.map(item => ({
          sticker: item.fileId,
          format,
          emoji_list: item.emojiList,
          ...(item.keywords.length ? { keywords: item.keywords } : {}),
        }))),
      })
    } else {
      for (const item of uploaded) {
        await callTelegramBotApi<boolean>(botToken, 'addStickerToSet', {
          user_id: user.id,
          name,
          sticker: JSON.stringify({
            sticker: item.fileId,
            format,
            emoji_list: item.emojiList,
            ...(item.keywords.length ? { keywords: item.keywords } : {}),
          }),
        })
      }
    }

    const url = type === 'custom_emoji'
      ? `https://t.me/addemoji/${name}`
      : `https://t.me/addstickers/${name}`
    return res.status(200).json({
      ok: true,
      name,
      title: title || undefined,
      type,
      format,
      count: uploaded.length,
      url,
      botUsername: bot.username,
    })
  } catch (error) {
    const status = error instanceof TelegramBotApiError ? error.status : 422
    const message = error instanceof Error ? error.message : 'The sticker pack could not be published.'
    console.error('Telegram sticker publish failed', message)
    return res.status(status).json({ error: message })
  }
}
