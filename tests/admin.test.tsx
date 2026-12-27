import { createHmac } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import React from 'react'
import { renderToString } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import handler, {
  adminBlobPath, buildPresetFromParams, isAdminUserId, mergedPresetPricing,
  normalizePaymentStats, normalizePresetOverrides, parseAdminIds,
} from '../api/preset.js'
import { TelegramStar } from '../src/components/ui.js'
import { PresetCard } from '../src/components/PresetCard.js'
import { PRESETS, applyPresetPricing } from '../src/lib/presets.js'
import type { Ctx } from '../src/app/types.js'

/* v8.13.0: real Telegram Star badge, Bday credit removed, owner
   admin panel (server-verified ADMIN_TELEGRAM_IDS, Blob pricing
   overrides + payment stats, consolidated into /api/preset so the
   API function count stays 12). No payment lock yet. */

const BOT_TOKEN = 'test-bot-token'
const OWNER_ID = 424242
const savedEnv = { ...process.env }

afterEach(() => {
  process.env = { ...savedEnv }
})

function signedInitData(userId: number): string {
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    query_id: 'test-query',
    user: JSON.stringify({ id: userId, first_name: 'Owner' }),
  })
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n')
  const secret = createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest()
  params.set('hash', createHmac('sha256', secret).update(dataCheckString).digest('hex'))
  return params.toString()
}

async function callHandler(body: Record<string, unknown>, headers: Record<string, string> = {}) {
  let status = 0
  let payload: Record<string, unknown> = {}
  const req = { method: 'POST', headers, body } as never
  const res = {
    setHeader: () => undefined,
    status: (code: number) => {
      status = code
      return { json: (value: Record<string, unknown>) => { payload = value } }
    },
  } as never
  await handler(req, res)
  return { status, payload }
}

function ownerHeaders(userId = OWNER_ID) {
  process.env.TELEGRAM_BOT_TOKEN = BOT_TOKEN
  process.env.ADMIN_TELEGRAM_IDS = `${OWNER_ID}, 777`
  delete process.env.BLOB_READ_WRITE_TOKEN
  return { 'x-telegram-init-data': signedInitData(userId) }
}

describe('v8.13.0 Telegram Star badge', () => {
  it('renders the exact owner-supplied Telegram Star path', () => {
    const html = renderToString(<TelegramStar size={14} />)
    expect(html).toContain('telegram-star')
    expect(html).toContain('viewBox="0 0 100 100"')
    // Distinctive coordinates from the supplied 1__1.svg glyph.
    expect(html).toContain('68.12999725341797,83.24800109863281')
    expect(html).toContain('53.38999938964844,18.874000549316406')
    expect(html).toContain('fill="currentColor"')
  })

  it('admin blob paths are unguessable when a bot token is set', () => {
    process.env.TELEGRAM_BOT_TOKEN = BOT_TOKEN
    const path = adminBlobPath('stickerforge/admin/payment-stats.json')
    expect(path).toMatch(/^stickerforge\/admin\/payment-stats-[0-9a-f]{32}\.json$/)
    expect(adminBlobPath('stickerforge/admin/payment-stats.json')).toBe(path)
    delete process.env.TELEGRAM_BOT_TOKEN
    expect(adminBlobPath('stickerforge/admin/payment-stats.json'))
      .toBe('stickerforge/admin/payment-stats.json')
  })

  it('paid card badge uses TelegramStar', () => {
    const ctx = {
      favourites: [], toggleFavourite: () => undefined,
      settings: { autoplay: false }, settingsReady: false,
      authHeaders: () => ({}),
    } as unknown as Ctx
    const flag = PRESETS.find(p => p.id === 'flag')!
    const html = renderToString(<PresetCard preset={flag} ctx={ctx} onClick={() => undefined} />)
    expect(html).toContain('telegram-star')
    expect(html).toContain('Paid preset, 50 Telegram Stars')
  })
})

describe('v8.13.0 Bday Duck credit removed', () => {
  it('template has no credit layer ind 17', () => {
    const template = JSON.parse(readFileSync(
      new URL('../api/_assets/bday-duck.json', import.meta.url), 'utf8',
    )) as { layers: Array<{ ind: number }> }
    expect(template.layers.some(layer => layer.ind === 17)).toBe(false)
    expect(template.layers).toHaveLength(25)
  })

  it('default and customised exports carry no credit layer', async () => {
    for (const text of ['', '25']) {
      const doc = await buildPresetFromParams({ presetId: 'bday-duck', text }) as {
        layers: Array<{ ind: number }>
      }
      expect(doc.layers.some(layer => layer.ind === 17)).toBe(false)
    }
  })
})

describe('v8.13.0 admin identity + pricing helpers', () => {
  it('parses ADMIN_TELEGRAM_IDS and checks membership', () => {
    const ids = parseAdminIds(' 123,456,,abc,-1,0,123 ')
    expect([...ids].sort((a, b) => a - b)).toEqual([123, 456])
    expect(isAdminUserId(456, ids)).toBe(true)
    expect(isAdminUserId(999, ids)).toBe(false)
    expect(isAdminUserId(undefined, ids)).toBe(false)
  })

  it('normalizes overrides, dropping unknown ids and bad prices', () => {
    expect(normalizePresetOverrides({
      presets: {
        flag: { paid: false, priceStars: 75 },
        'duck-tag': { paid: true, priceStars: 25 },
        nope: { paid: true, priceStars: 10 },
        'nokia-phone': { paid: true, priceStars: 0 },
        'operator-duck': { paid: 'yes', priceStars: 50 },
      },
    })).toEqual({
      flag: { paid: false, priceStars: 75 },
      'duck-tag': { paid: true, priceStars: 25 },
    })
  })

  it('merged pricing applies overrides over code defaults', () => {
    const merged = mergedPresetPricing({ flag: { paid: false, priceStars: 75 } })
    expect(merged.find(p => p.id === 'flag')).toEqual({ id: 'flag', paid: false, priceStars: 75 })
    expect(merged.find(p => p.id === 'after-dark')).toEqual({ id: 'after-dark', paid: true, priceStars: 50 })
    expect(merged.find(p => p.id === 'duck-tag')).toEqual({ id: 'duck-tag', paid: false, priceStars: 50 })
    const client = applyPresetPricing(PRESETS, merged)
    expect(client.find(p => p.id === 'flag')!.paid).toBe(false)
    expect(client.find(p => p.id === 'flag')!.priceStars).toBe(75)
  })

  it('stats normalize with empty state and derived totals', () => {
    expect(normalizePaymentStats(null)).toEqual({
      sales: 0, totalStars: 0, unlocks: 0, unlocksByPreset: {}, recentPayments: [],
    })
    const stats = normalizePaymentStats({
      unlocksByPreset: { flag: 2, 'nokia-phone': 1, bad: -3 },
      recentPayments: [
        { id: 'a', presetId: 'flag', presetName: 'Flag', stars: 50, username: '@buyer' },
        { id: 'b', presetId: 'nokia-phone', stars: 50 },
      ],
    })
    expect(stats.sales).toBe(2)
    expect(stats.totalStars).toBe(100)
    expect(stats.unlocks).toBe(3)
    expect(stats.recentPayments[0].username).toBe('buyer')
  })
})

describe('v8.13.0 admin endpoint auth', () => {
  it('admin actions are 403 unauthenticated and for non-owners', async () => {
    process.env.TELEGRAM_BOT_TOKEN = BOT_TOKEN
    process.env.ADMIN_TELEGRAM_IDS = String(OWNER_ID)
    expect((await callHandler({ action: 'admin-get' })).status).toBe(403)
    expect((await callHandler(
      { action: 'admin-get' },
      { 'x-telegram-init-data': signedInitData(999) },
    )).status).toBe(403)
    expect((await callHandler(
      { action: 'admin-update', presetId: 'flag', paid: false, priceStars: 10 },
      { 'x-telegram-init-data': signedInitData(999) },
    )).status).toBe(403)
  })

  it('owner admin-get returns all presets + empty stats without Blob', async () => {
    const { status, payload } = await callHandler({ action: 'admin-get' }, ownerHeaders())
    expect(status).toBe(200)
    const presets = payload.presets as Array<Record<string, unknown>>
    expect(presets).toHaveLength(PRESETS.length)
    expect(presets.find(p => p.id === 'flag')).toMatchObject({ paid: true, priceStars: 50 })
    expect(payload.stats).toMatchObject({ sales: 0, totalStars: 0, unlocks: 0, recentPayments: [] })
  })

  it('catalog reports isAdmin only for the verified owner', async () => {
    const owner = await callHandler({ action: 'catalog' }, ownerHeaders())
    expect(owner.status).toBe(200)
    expect(owner.payload.isAdmin).toBe(true)
    expect(owner.payload.presets).toHaveLength(PRESETS.length)
    const other = await callHandler({ action: 'catalog' }, ownerHeaders(999))
    expect(other.payload.isAdmin).toBe(false)
  })

  it('owner update validates price, then needs Blob storage', async () => {
    const bad = await callHandler(
      { action: 'admin-update', presetId: 'flag', paid: true, priceStars: 0 },
      ownerHeaders(),
    )
    expect(bad.status).toBe(400)
    const noBlob = await callHandler(
      { action: 'admin-update', presetId: 'flag', paid: false, priceStars: 75 },
      ownerHeaders(),
    )
    expect(noBlob.status).toBe(503)
  })

  it('admin row renders only for server-verified admin; API count stays 12', () => {
    const profile = readFileSync(new URL('../src/screens/Profile.tsx', import.meta.url), 'utf8')
    expect(profile).toContain('{ctx.isAdmin && (')
    expect(profile).toContain('Admin panel')
    const apiFiles = [
      ...readdirSync(new URL('../api/', import.meta.url)),
      ...readdirSync(new URL('../api/lib/', import.meta.url)).map(name => `lib/${name}`),
    ].filter(name => name.endsWith('.ts') && !name.endsWith('.d.ts'))
    expect(apiFiles).toHaveLength(12)
  })
})
