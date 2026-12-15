import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { parseEmojiList, stickerSetName, validateTelegramInitData } from '../api/lib/telegram.js'

function signedInitData(token: string, authDate: number): string {
  const params = new URLSearchParams({
    auth_date: String(authDate),
    query_id: 'AAE-test',
    user: JSON.stringify({ id: 123456, first_name: 'Test', username: 'tester' }),
  })
  const check = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n')
  const secret = createHmac('sha256', 'WebAppData').update(token).digest()
  params.set('hash', createHmac('sha256', secret).update(check).digest('hex'))
  return params.toString()
}

describe('Telegram Mini App initData', () => {
  it('accepts a correctly signed payload', () => {
    const now = 1_800_000_000
    const result = validateTelegramInitData(signedInitData('123:ABC', now), '123:ABC', 86_400, now + 10)
    expect(result.user.id).toBe(123456)
  })

  it('rejects tampered and expired payloads', () => {
    const now = 1_800_000_000
    const valid = signedInitData('123:ABC', now)
    expect(() => validateTelegramInitData(valid.replace('123456', '999999'), '123:ABC', 86_400, now)).toThrow()
    expect(() => validateTelegramInitData(valid, '123:ABC', 60, now + 120)).toThrow(/expired/)
  })
})

describe('sticker pack helpers', () => {
  it('creates Telegram-safe set names', () => {
    expect(stickerSetName('My Cool Pack!', 'StickerForgeBot')).toBe('My_Cool_Pack_by_StickerForgeBot')
    expect(stickerSetName('123', 'StickerForgeBot')).toBe('pack_123_by_StickerForgeBot')
    expect(stickerSetName('already_by_StickerForgeBot', 'StickerForgeBot')).toBe('already_by_StickerForgeBot')
  })

  it('parses and deduplicates emoji', () => {
    expect(parseEmojiList('✨ 😀 ✨')).toEqual(['✨', '😀'])
    expect(parseEmojiList('')).toEqual(['✨'])
  })
})
