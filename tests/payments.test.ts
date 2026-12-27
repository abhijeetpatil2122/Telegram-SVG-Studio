import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'

/* v8.14.0: Stars per-creation paid lock + admin page. Blob and the
   Bot API are mocked; payment state transitions are pure. */

const blobStore = new Map<string, string>()
vi.mock('@vercel/blob', () => ({
  get: async (pathname: string) => {
    const value = blobStore.get(pathname)
    if (value === undefined) return null
    return { statusCode: 200, stream: new Response(value).body, blob: { etag: 'etag-1' } }
  },
  put: async (pathname: string, body: string) => {
    blobStore.set(pathname, String(body))
    return { url: `https://blob.test/${pathname}`, pathname }
  },
  list: async ({ prefix }: { prefix: string }) => ({
    blobs: [...blobStore.keys()].filter(k => k.startsWith(prefix))
      .map(pathname => ({ pathname, url: `https://blob.test/${pathname}` })),
    hasMore: false,
  }),
}))

import handler, {
  addPreviewWatermark, creationHashFor, normalizeAdminSettings,
  ownerFreeCreationFor, paidExportGraceExpired, statsFromOrders,
} from '../api/preset.js'
import { PRESETS, applyPresetPricing } from '../src/lib/presets.js'
import {
  applySuccessfulPayment, buildRefundReply, loadOrder, saveOrder, signUnlockToken,
  starsInvoiceParams, unlockTokenForOrder, validatePreCheckout,
  verifyUnlockToken, type PaymentOrder,
} from '../api/lib/telegram.js'
import { buildPaymentReply, buildStartReply, BOT_COMMANDS } from '../api/bot.js'

const BOT_TOKEN = 'test-bot-token'
const OWNER_ID = 424242
const savedEnv = { ...process.env }
afterEach(() => {
  process.env = { ...savedEnv }
  blobStore.clear()
  vi.unstubAllGlobals()
})

function signedInitData(userId: number): string {
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    query_id: 'test-query',
    user: JSON.stringify({ id: userId, first_name: 'Buyer', username: 'buyer' }),
  })
  const dataCheckString = [...params.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`).join('\n')
  const secret = createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest()
  params.set('hash', createHmac('sha256', secret).update(dataCheckString).digest('hex'))
  return params.toString()
}
function env(userId = 999) {
  process.env.TELEGRAM_BOT_TOKEN = BOT_TOKEN
  process.env.ADMIN_TELEGRAM_IDS = String(OWNER_ID)
  process.env.BLOB_READ_WRITE_TOKEN = 'blob-token'
  return { 'x-telegram-init-data': signedInitData(userId) }
}
async function call(body: Record<string, unknown>, headers: Record<string, string> = {}) {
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
const order = (patch: Partial<PaymentOrder> = {}): PaymentOrder => ({
  id: 'sf_0123456789abcdef0123456789abcdef', userId: 999, username: 'buyer',
  presetId: 'flag', presetName: 'Flag', stars: 50,
  creationHash: 'a'.repeat(64), status: 'pending',
  createdAt: new Date().toISOString(), ...patch,
})

describe('Stars payment primitives', () => {
  it('invoice params follow the official Stars shape', () => {
    const params = starsInvoiceParams(order())
    expect(params.currency).toBe('XTR')
    expect(params.provider_token).toBe('')
    expect(params.payload).toBe(order().id)
    expect(JSON.parse(String(params.prices))).toEqual([{ label: 'Flag', amount: 50 }])
  })

  it('pre-checkout validates order, user, currency and amount', () => {
    const query = {
      id: 'q1', from: { id: 999 }, currency: 'XTR',
      total_amount: 50, invoice_payload: order().id,
    }
    expect(validatePreCheckout(order(), query)).toEqual({ ok: true })
    expect(validatePreCheckout(null, query).ok).toBe(false)
    expect(validatePreCheckout(order(), { ...query, from: { id: 1 } }).ok).toBe(false)
    expect(validatePreCheckout(order(), { ...query, total_amount: 1 }).ok).toBe(false)
    expect(validatePreCheckout(order({ status: 'paid' }), query).ok).toBe(false)
  })

  it('successful_payment grants exactly once and flags duplicates', () => {
    const payment = {
      currency: 'XTR', total_amount: 50,
      invoice_payload: order().id, telegram_payment_charge_id: 'charge-1',
    }
    const first = applySuccessfulPayment(order(), payment, 999)
    expect(first.changed).toBe(true)
    expect(first.order.status).toBe('paid')
    expect(first.order.chargeId).toBe('charge-1')
    const again = applySuccessfulPayment(first.order, payment, 999)
    expect(again.changed).toBe(false)
    expect(again.duplicateCharge).toBeUndefined()
    const dup = applySuccessfulPayment(first.order,
      { ...payment, telegram_payment_charge_id: 'charge-2' }, 999)
    expect(dup.duplicateCharge).toBe('charge-2')
    expect(applySuccessfulPayment(order(), payment, 1).changed).toBe(false)
  })

  it('unlock token is bound, signed and expiring', () => {
    const token = unlockTokenForOrder(order({ status: 'paid' }), BOT_TOKEN)
    expect(verifyUnlockToken(token, BOT_TOKEN)?.pid).toBe('flag')
    expect(verifyUnlockToken(`${token}x`, BOT_TOKEN)).toBeNull()
    expect(verifyUnlockToken(token, 'other-token')).toBeNull()
    const expired = signUnlockToken(
      { oid: order().id, uid: 999, pid: 'flag', hash: 'a'.repeat(64), exp: 1 }, BOT_TOKEN)
    expect(verifyUnlockToken(expired, BOT_TOKEN)).toBeNull()
  })

  it('stats aggregate paid orders only, with refund rows kept', () => {
    const stats = statsFromOrders([
      order({ status: 'paid', paidAt: '2026-12-27T00:00:00Z' }),
      order({ id: 'sf_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', status: 'refunded', stars: 50 }),
      order({ id: 'sf_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', status: 'pending' }),
    ])
    expect(stats.sales).toBe(1)
    expect(stats.totalStars).toBe(50)
    expect(stats.unlocksByPreset).toEqual({ flag: 1 })
    expect(stats.recentPayments).toHaveLength(2)
  })

  it('preview watermark adds a front layer without touching the doc', () => {
    const doc = { op: 120, layers: [{ ind: 3 }] }
    const marked = addPreviewWatermark(doc) as { layers: Array<{ nm?: string }> }
    expect(marked.layers).toHaveLength(2)
    expect(marked.layers[0].nm).toBe('StickerForge preview')
    expect(doc.layers).toHaveLength(1)
  })
})

describe('paid lock enforcement', () => {
  it('paid export is 402 for user and dev key, free for owner, free preset unaffected', async () => {
    const paidBody = { action: 'export', presetId: 'flag', text: 'VIP', content: 'text' }
    expect((await call(paidBody, env(999))).status).toBe(402)
    const dev = await call(paidBody, { 'x-dev-key': 'not-the-dev-key' })
    expect(dev.status).toBe(401)
    expect((await call(paidBody, env(OWNER_ID))).status).toBe(200)
    const free = await call(
      { action: 'export', presetId: 'duck-tag', text: 'HI', content: 'text' }, env(999))
    expect(free.status).toBe(200)
  })

  it('paid preview is watermarked and locked, owner preview is clean', async () => {
    const body = { action: 'preview', presetId: 'flag', text: 'VIP', content: 'text' }
    const user = await call(body, env(999))
    expect(user.status).toBe(200)
    expect(user.payload.locked).toBe(true)
    const layers = (user.payload.doc as { layers: Array<{ nm?: string }> }).layers
    expect(layers[0].nm).toBe('StickerForge preview')
    const owner = await call(body, env(OWNER_ID))
    expect(owner.payload.locked).toBe(false)
    const ownerLayers = (owner.payload.doc as { layers: Array<{ nm?: string }> }).layers
    expect(ownerLayers[0].nm).not.toBe('StickerForge preview')
  })

  it('pay-create stores a pending order and returns an invoice link; pay-status issues token after payment', async () => {
    const headers = env(999)
    const fetchMock = vi.fn(async (url: string, init?: { body?: string }) => {
      expect(String(url)).toContain('/createInvoiceLink')
      const sent = JSON.parse(String(init?.body)) as Record<string, unknown>
      expect(sent.currency).toBe('XTR')
      expect(sent.provider_token).toBe('')
      expect(sent.prices).toEqual([{ label: 'Flag', amount: 50 }])
      return new Response(JSON.stringify({ ok: true, result: 'https://t.me/invoice/test' }),
        { headers: { 'Content-Type': 'application/json' } })
    })
    vi.stubGlobal('fetch', fetchMock)
    const body = { action: 'pay-create', presetId: 'flag', text: 'VIP', content: 'text' }
    const created = await call(body, headers)
    expect(created.status).toBe(200)
    expect(created.payload.invoiceLink).toBe('https://t.me/invoice/test')
    const orderId = String(created.payload.orderId)
    const pending = await loadOrder(orderId, BOT_TOKEN)
    expect(pending?.status).toBe('pending')
    expect(pending?.creationHash).toBe(creationHashFor(body as never))

    const before = await call({ action: 'pay-status', presetId: 'flag', orderId }, headers)
    expect(before.payload.status).toBe('pending')
    expect(before.payload.unlockToken).toBeUndefined()

    // Bot webhook would do this on successful_payment.
    const paid = applySuccessfulPayment(pending!, {
      currency: 'XTR', total_amount: 50, invoice_payload: orderId,
      telegram_payment_charge_id: 'charge-9',
    }, 999)
    await saveOrder(paid.order, BOT_TOKEN)
    const after = await call({ action: 'pay-status', presetId: 'flag', orderId }, headers)
    expect(after.payload.status).toBe('paid')
    const token = String(after.payload.unlockToken)
    expect(token).toBeTruthy()

    const exported = await call(
      { action: 'export', presetId: 'flag', text: 'VIP', content: 'text', unlockToken: token }, headers)
    expect(exported.status).toBe(200)
    // Changed design = new creation: same token no longer unlocks.
    const changed = await call(
      { action: 'export', presetId: 'flag', text: 'OTHER', content: 'text', unlockToken: token }, headers)
    expect(changed.status).toBe(402)
    // Another user cannot reuse the token.
    const stolen = await call(
      { action: 'export', presetId: 'flag', text: 'VIP', content: 'text', unlockToken: token }, env(555))
    expect(stolen.status).toBe(402)
  })

  it('admin refund is owner-only and refunds via Bot API', async () => {
    const headers = env(OWNER_ID)
    await saveOrder(order({ status: 'paid', chargeId: 'charge-1' }), BOT_TOKEN)
    expect((await call({ action: 'admin-refund', orderId: order().id }, env(999))).status).toBe(403)
    const botCalls: Array<{ url: string; body: Record<string, unknown> }> = []
    const fetchMock = vi.fn(async (url: string, init?: { body?: string }) => {
      botCalls.push({ url: String(url), body: JSON.parse(String(init?.body)) as Record<string, unknown> })
      return new Response(JSON.stringify({ ok: true, result: true }),
        { headers: { 'Content-Type': 'application/json' } })
    })
    vi.stubGlobal('fetch', fetchMock)
    const refunded = await call({ action: 'admin-refund', orderId: order().id }, headers)
    expect(refunded.status).toBe(200)
    expect((await loadOrder(order().id, BOT_TOKEN))?.status).toBe('refunded')
    // Refund first, then a professional notice to the buyer's chat.
    expect(botCalls[0].url).toContain('/refundStarPayment')
    expect(botCalls[0].body).toEqual({ user_id: 999, telegram_payment_charge_id: 'charge-1' })
    expect(botCalls[1].url).toContain('/sendMessage')
    expect(botCalls[1].body.chat_id).toBe(999)
    expect(String(botCalls[1].body.text)).toContain('Refund processed')
    expect(String(botCalls[1].body.text)).toContain('Flag')
    expect(String(botCalls[1].body.text)).toContain('50 Stars')
  })
})

describe('bot payment surface + admin page', () => {
  it('bot has terms/support/paysupport commands and replies', () => {
    expect(BOT_COMMANDS.map(c => c.command)).toContain('paysupport')
    const reply = buildStartReply(
      { message: { chat: { id: 1 }, text: '/paysupport', from: { first_name: 'A' } } },
      'https://example.test')
    expect(reply?.text).toContain('support')
    expect(reply?.text).toContain('@ReligiousKid')
    expect(reply?.text).toContain('@Para0x')
    const bot = readFileSync(new URL('../api/bot.ts', import.meta.url), 'utf8')
    expect(bot).toContain("'pre_checkout_query'")
    expect(bot).toContain('answerPreCheckoutQuery')
    expect(bot).toContain('successful_payment')
  })

  it('admin is a page with stats bars and refund, editor warns one-time', () => {
    const admin = readFileSync(new URL('../src/components/AdminPanel.tsx', import.meta.url), 'utf8')
    expect(admin).toContain('AdminScreen')
    expect(admin).toContain('admin-bar-fill')
    expect(admin).toContain('Refund')
    expect(admin).not.toContain('<Sheet')
    const editor = readFileSync(new URL('../src/screens/Editor.tsx', import.meta.url), 'utf8')
    expect(editor).toContain('One-time payment')
    expect(editor).toContain('openInvoice')
    expect(editor).toContain('pay-status')
  })
})

describe('v8.14.1 owner toggle, live pricing, subtle watermark, pill + menu', () => {
  it('watermark has no star shapes, only subtle bars', () => {
    const marked = addPreviewWatermark({ op: 120, layers: [{ ind: 3 }] }) as {
      layers: Array<{ shapes: Array<Record<string, unknown>> }>
    }
    const shapes = JSON.stringify(marked.layers[0].shapes)
    expect(shapes).not.toContain('#f5a623')
    expect(marked.layers[0].shapes).toHaveLength(2)
  })

  it('owner free toggle defaults on, persists per owner, locks owner when off', async () => {
    process.env.ADMIN_TELEGRAM_IDS = String(OWNER_ID)
    expect(ownerFreeCreationFor(normalizeAdminSettings(null), OWNER_ID)).toBe(true)
    expect(ownerFreeCreationFor(
      normalizeAdminSettings({ ownerFreeCreation: { [OWNER_ID]: false, x: false } }), OWNER_ID)).toBe(false)
    expect(ownerFreeCreationFor(normalizeAdminSettings(null), 999)).toBe(false)

    const paidBody = { action: 'export', presetId: 'flag', text: 'VIP', content: 'text' }
    expect((await call(paidBody, env(OWNER_ID))).status).toBe(200)
    // Non-owner cannot flip it.
    expect((await call({ action: 'admin-owner-free', free: false }, env(999))).status).toBe(403)
    const off = await call({ action: 'admin-owner-free', free: false }, env(OWNER_ID))
    expect(off.status).toBe(200)
    expect(off.payload.ownerFreeCreation).toBe(false)
    // Now owner is locked like a user: export 402, preview locked,
    // catalog reports the toggle, pay-create allowed at real price.
    expect((await call(paidBody, env(OWNER_ID))).status).toBe(402)
    const preview = await call({ ...paidBody, action: 'preview' }, env(OWNER_ID))
    expect(preview.payload.locked).toBe(true)
    const catalog = await call({ action: 'catalog' }, env(OWNER_ID))
    expect(catalog.payload.isAdmin).toBe(true)
    expect(catalog.payload.ownerFreeCreation).toBe(false)
    const adminGet = await call({ action: 'admin-get' }, env(OWNER_ID))
    expect(adminGet.payload.ownerFreeCreation).toBe(false)
    // Back on restores free creation.
    await call({ action: 'admin-owner-free', free: true }, env(OWNER_ID))
    expect((await call(paidBody, env(OWNER_ID))).status).toBe(200)
  })

  it('admin price change is visible in the very next catalog read (live)', async () => {
    const before = await call({ action: 'catalog' }, env(999))
    const flagBefore = (before.payload.presets as Array<{ id: string; priceStars: number }>)
      .find(p => p.id === 'flag')
    expect(flagBefore?.priceStars).toBe(50)
    await call(
      { action: 'admin-update', presetId: 'flag', paid: true, priceStars: 75 }, env(OWNER_ID))
    const after = await call({ action: 'catalog' }, env(999))
    const flagAfter = (after.payload.presets as Array<{ id: string; priceStars: number }>)
      .find(p => p.id === 'flag')
    expect(flagAfter?.priceStars).toBe(75)
    const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
    expect(app).toContain('setInterval(loadCatalog, 15000)')
    expect(app).toContain('visibilitychange')
  })

  it('paid notice is a one-line pill with ? tooltip, menu check slot fixed', () => {
    const editor = readFileSync(new URL('../src/screens/Editor.tsx', import.meta.url), 'utf8')
    expect(editor).toContain('paid-lock-pill')
    expect(editor).toContain('HelpCircle')
    expect(editor).toContain('paid-lock-tip')
    expect(editor).not.toContain('paid-lock-card')
    const home = readFileSync(new URL('../src/screens/Home.tsx', import.meta.url), 'utf8')
    expect(home).toContain('category-menu-check')
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
    expect(css).toContain('grid-template-columns: minmax(0, 1fr) auto 20px')
    const admin = readFileSync(new URL('../src/components/AdminPanel.tsx', import.meta.url), 'utf8')
    expect(admin).toContain('Free creation for me')
  })
})


describe('v8.14.2 payment UX + security fixes', () => {
  it('unchanged catalog pricing keeps preset identity (no preview rebuild churn)', () => {
    const pricing = PRESETS.map(p => ({ id: p.id, paid: Boolean(p.paid), priceStars: p.priceStars ?? 50 }))
    expect(applyPresetPricing(PRESETS, pricing)).toBe(PRESETS)
    const changed = applyPresetPricing(PRESETS,
      pricing.map(p => (p.id === 'flag' ? { ...p, priceStars: 75 } : p)))
    expect(changed).not.toBe(PRESETS)
    expect(changed.find(p => p.id === 'flag')!.priceStars).toBe(75)
    expect(changed.find(p => p.id === 'duck-tag')).toBe(PRESETS.find(p => p.id === 'duck-tag'))
    const editor = readFileSync(new URL('../src/screens/Editor.tsx', import.meta.url), 'utf8')
    expect(editor).toContain('lastPreviewSignature')
    expect(editor).toContain('[preset.id, text,')
    const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
    expect(app).toContain('inFlight')
  })

  it('payment unlocks only: no auto-create, success notice, stale result cleared', () => {
    const editor = readFileSync(new URL('../src/screens/Editor.tsx', import.meta.url), 'utf8')
    expect(editor).not.toContain('await make(state.unlockToken)')
    expect(editor).not.toContain('Paid — making your creation now')
    expect(editor).toContain('Payment successful')
    expect(editor).toContain('Tap Create TGS sticker to make it')
    expect(editor).toContain('result.signature !== resultSignature')
    expect(editor).toContain('result.signature === resultSignature')
    // Inventory save happens only inside make(), after a real export.
    expect(editor.match(/saveCreation/g)).toHaveLength(1)
    expect(editor.indexOf('saveCreation')).toBeGreaterThan(editor.indexOf('const make ='))
    expect(editor).toContain(
      'One-time payment — check your creation carefully before paying; changing the design after paying is a new creation.')
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
    expect(css).toContain('.paid-lock-warning { color: var(--tg-theme-destructive-text-color')
  })

  it('one payment is one creation: grace window then consumed', async () => {
    const headers = env(999)
    const body = { action: 'export', presetId: 'flag', text: 'VIP', content: 'text' }
    const paidOrder = order({
      status: 'paid', chargeId: 'charge-grace',
      creationHash: creationHashFor(body as never),
    })
    await saveOrder(paidOrder, BOT_TOKEN)
    const token = unlockTokenForOrder(paidOrder, BOT_TOKEN)
    expect((await call({ ...body, unlockToken: token }, headers)).status).toBe(200)
    const stamped = await loadOrder(paidOrder.id, BOT_TOKEN)
    expect(stamped?.exportedAt).toBeTruthy()
    expect(paidExportGraceExpired(stamped!)).toBe(false)
    // Retry inside grace still works (lost response / Send retry).
    expect((await call({ ...body, unlockToken: token }, headers)).status).toBe(200)
    // After grace: export consumed, pay-status stops re-issuing tokens.
    await saveOrder(
      { ...stamped!, exportedAt: new Date(Date.now() - 16 * 60 * 1000).toISOString() }, BOT_TOKEN)
    expect(paidExportGraceExpired((await loadOrder(paidOrder.id, BOT_TOKEN))!)).toBe(true)
    const consumed = await call({ ...body, unlockToken: token }, headers)
    expect(consumed.status).toBe(402)
    expect(consumed.payload.consumed).toBe(true)
    const status = await call(
      { action: 'pay-status', presetId: 'flag', orderId: paidOrder.id }, headers)
    expect(status.payload.consumed).toBe(true)
    expect(status.payload.unlockToken).toBeUndefined()
  })

  it('transaction history paginates 20 per page over all records', () => {
    const orders = Array.from({ length: 45 }, (_, i) => order({
      id: `sf_${String(i).padStart(32, '0')}`,
      status: i % 5 === 4 ? 'refunded' : 'paid',
      paidAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
      chargeId: `charge-${i}`,
    }))
    const page1 = statsFromOrders(orders, 1)
    expect(page1.recentPayments).toHaveLength(20)
    expect(page1.totalTransactions).toBe(45)
    expect(page1.paymentTotalPages).toBe(3)
    expect(page1.recentPayments[0].chargeId).toBe('charge-44')
    const page3 = statsFromOrders(orders, 3)
    expect(page3.recentPayments).toHaveLength(5)
    expect(statsFromOrders(orders, 99).paymentPage).toBe(3)
    // Sales/stars aggregate the whole ledger, not just the page.
    expect(page1.sales).toBe(36)
  })

  it('manual refund by transaction id, with direct fallback by user id', async () => {
    const headers = env(OWNER_ID)
    await saveOrder(order({ status: 'paid', chargeId: 'charge-manual' }), BOT_TOKEN)
    const calls: Array<Record<string, unknown>> = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { body?: string }) => {
      // listOrders fetches Blob URLs; serve them from the mock store.
      if (String(url).startsWith('https://blob.test/')) {
        const value = blobStore.get(String(url).slice('https://blob.test/'.length))
        return new Response(value ?? 'null', { headers: { 'Content-Type': 'application/json' } })
      }
      calls.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
      return new Response(JSON.stringify({ ok: true, result: true }),
        { headers: { 'Content-Type': 'application/json' } })
    }))
    expect((await call({ action: 'admin-refund', chargeId: 'charge-manual' }, env(999))).status).toBe(403)
    const found = await call({ action: 'admin-refund', chargeId: 'charge-manual' }, headers)
    expect(found.status).toBe(200)
    expect((await loadOrder(order().id, BOT_TOKEN))?.status).toBe('refunded')
    // Unknown charge without user id: clear error, no refund call.
    const missing = await call({ action: 'admin-refund', chargeId: 'charge-unknown' }, headers)
    expect(missing.status).toBe(404)
    expect(String(missing.payload.error)).toContain('user id')
    // Unknown charge with user id refunds directly via Bot API.
    const direct = await call(
      { action: 'admin-refund', chargeId: 'charge-unknown', userId: 555 }, headers)
    expect(direct.status).toBe(200)
    expect(calls[0]).toEqual({ user_id: 999, telegram_payment_charge_id: 'charge-manual' })
    expect(calls[1].chat_id).toBe(999)
    expect(String(calls[1].text)).toContain('Refund processed')
    expect(calls[2]).toEqual({ user_id: 555, telegram_payment_charge_id: 'charge-unknown' })
    expect(calls[3].chat_id).toBe(555)
    expect(String(calls[3].text)).toContain('Refund processed')
    expect(String(calls[3].text)).not.toContain('charge-unknown')
  })

  it('bot payment confirmation names preset and stars; admin/inventory UI fixes present', () => {
    const reply = buildPaymentReply(order({ status: 'paid' }))
    expect(reply.chat_id).toBe(999)
    expect(reply.text).toContain('Payment successful')
    expect(reply.text).toContain('50 Stars')
    expect(reply.text).toContain('Flag')
    expect(reply.text).toContain('Create TGS sticker')
    const bot = readFileSync(new URL('../api/bot.ts', import.meta.url), 'utf8')
    expect(bot).toContain('buildPaymentReply(result.order)')
    const admin = readFileSync(new URL('../src/components/AdminPanel.tsx', import.meta.url), 'utf8')
    expect(admin).toContain('Undo2')
    expect(admin).toContain('Manual refund')
    expect(admin).toContain('kept indefinitely')
    expect(admin).not.toContain("slice(0, 20)")
    const ui = readFileSync(new URL('../src/components/ui.tsx', import.meta.url), 'utf8')
    expect(ui).toContain('document.fonts?.ready')
    expect(ui).toContain('width: `${indicator.w}px`')
    expect(ui).not.toContain('scaleX(${indicator.w / 100})')
  })
})

describe('v8.14.3 admin sections + refund notice', () => {
  it('history and manual refund are separate cards, not a separator line', () => {
    const admin = readFileSync(new URL('../src/components/AdminPanel.tsx', import.meta.url), 'utf8')
    expect(admin).toContain('<h2 className="group-head">Recent payments</h2>')
    expect(admin).toContain('<h2 className="group-head">Manual refund</h2>')
    const historyAt = admin.indexOf('Recent payments')
    const manualAt = admin.indexOf('Manual refund</h2>')
    // A card closes and a new grouped card opens between them.
    expect(admin.slice(historyAt, manualAt)).toContain('</div>\n\n          <div className="card grouped-card">')
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
    expect(css).toContain('.admin-manual-refund { margin-top: 0; padding-top: 0; border-top: 0; }')
  })

  it('refund reply is simple: preset name + amount, no transaction id (v8.14.4)', () => {
    const reply = buildRefundReply({ userId: 999, presetName: 'Flag', stars: 50, chargeId: 'charge-1' })
    expect(reply.chat_id).toBe(999)
    expect(reply.text).toContain('Refund processed')
    expect(reply.text).toContain('50 Stars')
    expect(reply.text).toContain('Flag sticker creation')
    expect(reply.text).not.toContain('charge-1')
    expect(reply.text).not.toContain('Transaction')
    const generic = buildRefundReply({ userId: 555, chargeId: 'charge-x' })
    expect(generic.text).toContain('Your Stars')
    expect(generic.text).not.toContain('charge-x')
  })
})
