import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  buildStartReply, miniAppUrl, parseSendRequest, sendTarget, verifyWebhookSecret,
} from '../api/bot.js'

describe('bot /start reply', () => {
  it('builds welcome + Mini App button for a message', () => {
    const reply = buildStartReply(
      { message: { chat: { id: 42 }, text: '/start', from: { first_name: 'Abhi' } } },
      'https://example.vercel.app',
    )
    expect(reply?.chat_id).toBe(42)
    expect(reply?.text).toContain('Abhi')
    const markup = JSON.parse(reply?.reply_markup || '{}') as {
      inline_keyboard: Array<Array<{ text: string; web_app: { url: string } }>>
    }
    expect(markup.inline_keyboard[0][0].text).toContain('Open StickerForge')
    expect(markup.inline_keyboard[0][0].web_app.url).toBe('https://example.vercel.app')
  })

  it('chat menu button text is just StickerForge (setup rerun applies it)', () => {
    const bot = readFileSync(new URL('../api/bot.ts', import.meta.url), 'utf8')
    expect(bot).toContain("menu_button: JSON.stringify({ type: 'web_app', text: 'StickerForge', web_app: { url } })")
    expect(bot).not.toContain("text: 'Open StickerForge'")
  })

  it('only replies to /start /create /help, ignores every other message', () => {
    for (const text of ['hello', 'hi there', '/unknown', 'start', '', undefined]) {
      expect(buildStartReply({ message: { chat: { id: 42 }, text } }, 'https://x.app')).toBeNull()
    }
    expect(buildStartReply({ edited_message: { chat: { id: 42 }, text: '/start' } }, 'https://x.app')).toBeNull()
    for (const text of ['/start', '/create', '/help', '/start@TgsForgeBot', '/help please']) {
      expect(buildStartReply({ message: { chat: { id: 42 }, text } }, 'https://x.app')?.chat_id).toBe(42)
    }
  })

  it('ignores updates without a chat', () => {
    expect(buildStartReply({ poll: {} }, 'https://x.app')).toBeNull()
    expect(buildStartReply(null, 'https://x.app')).toBeNull()
  })

  it('defaults the Mini App URL and honours https override', () => {
    expect(miniAppUrl({})).toContain('vercel.app')
    expect(miniAppUrl({ MINIAPP_URL: 'https://custom.app' })).toBe('https://custom.app')
    expect(miniAppUrl({ MINIAPP_URL: 'http://insecure.app' })).toContain('vercel.app')
  })

  it('verifies the webhook secret only when configured', () => {
    expect(verifyWebhookSecret(undefined, undefined)).toBe(false) // fail closed
    expect(verifyWebhookSecret('s3cret', 's3cret')).toBe(true)
    expect(verifyWebhookSecret('wrong', 's3cret')).toBe(false)
    expect(verifyWebhookSecret(undefined, 's3cret')).toBe(false)
  })
})

describe('send-to-chat validation', () => {
  it('routes sticker formats to sendSticker and others to sendDocument', () => {
    expect(sendTarget('a.webm')?.method).toBe('sendSticker')
    expect(sendTarget('a.tgs')?.method).toBe('sendSticker')
    expect(sendTarget('a.webp')?.method).toBe('sendSticker')
    expect(sendTarget('a.png')?.method).toBe('sendDocument')
    expect(sendTarget('a.exe')).toBeNull()
  })

  it('accepts base64 payloads and sanitizes the filename', () => {
    const req = parseSendRequest({ initData: 'x', filename: 'my sticker!.webm', dataBase64: 'AAAA' })
    expect(req.filename).toBe('my-sticker-.webm')
    expect(req.mime).toBe('video/webm')
  })

  it('rejects missing initData, missing data and foreign blob URLs', () => {
    expect(() => parseSendRequest({ filename: 'a.webm', dataBase64: 'AAAA' })).toThrow(/inside Telegram/)
    expect(() => parseSendRequest({ initData: 'x', filename: 'a.webm' })).toThrow(/No sticker/)
    expect(() => parseSendRequest({
      initData: 'x', filename: 'a.webm', blobUrl: 'https://evil.example.com/a.webm',
    })).toThrow(/StickerForge-hosted/)
    expect(parseSendRequest({
      initData: 'x', filename: 'a.webm',
      blobUrl: 'https://abc.public.blob.vercel-storage.com/a.webm',
    }).blobUrl).toContain('vercel-storage')
  })
})

