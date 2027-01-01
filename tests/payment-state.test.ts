import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  PAID_CLOUD_KEY, clearPaidRecord, designFingerprint, loadPaidPointer,
  paidLocalKey, parsePaidRecord, readPaidRecord, savePaidRecord,
  type PaidCreationRecord,
} from '../src/lib/payment-state.js'
import type { TelegramWebApp } from '../src/lib/telegram.js'

/* v8.14.4: pay -> minimise -> reopen asked to pay again. The
   unlock + design were editor memory only; a WebView reload lost
   both. Persist order + design locally and a pointer in
   CloudStorage, restore + re-check pay-status on mount/focus. */

const ORDER_ID = `sf_${'a'.repeat(32)}`
const record: PaidCreationRecord = {
  v: 1, presetId: 'flag', orderId: ORDER_ID, userId: 999,
  signature: '{"action":"export","presetId":"flag","text":"VIP"}',
  design: { action: 'export', presetId: 'flag', text: 'VIP' },
  savedAt: Date.now(),
}

function localMock(seed: Record<string, string> = {}) {
  const map = new Map(Object.entries(seed))
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v) },
    removeItem: (k: string) => { map.delete(k) },
  }
}

function tgMock(cloud: Record<string, string>): TelegramWebApp {
  return {
    initData: 'query_id=AAE&hash=abc',
    CloudStorage: {
      getItem: (k, cb) => cb(null, cloud[k] ?? ''),
      setItem: (k, v) => { cloud[k] = v },
      removeItem: k => { delete cloud[k] },
    },
  } as TelegramWebApp
}

describe('paid creation persistence', () => {
  it('saves design locally and a small pointer in CloudStorage', async () => {
    const store = localMock()
    const cloud: Record<string, string> = {}
    savePaidRecord(tgMock(cloud), record, store)
    expect(readPaidRecord('flag', 999, store)).toEqual(record)
    // Cloud value stays far under the 4096-char CloudStorage limit
    // even though the local design may carry a logo SVG.
    expect(cloud[PAID_CLOUD_KEY].length).toBeLessThan(300)
    const pointer = await loadPaidPointer(tgMock(cloud))
    expect(pointer?.orderId).toBe(ORDER_ID)
    expect(pointer?.fingerprint).toBe(designFingerprint(record.signature))
  })

  it('never restores another account, a stale, or a malformed record', () => {
    const raw = JSON.stringify(record)
    expect(parsePaidRecord(raw, 'flag', 111)).toBeNull()
    expect(parsePaidRecord(raw, 'cube')).toBeNull()
    expect(parsePaidRecord(JSON.stringify({ ...record, savedAt: 0 }), 'flag', 999)).toBeNull()
    expect(parsePaidRecord('not json', 'flag')).toBeNull()
    expect(parsePaidRecord(JSON.stringify({ ...record, orderId: 'x' }), 'flag')).toBeNull()
  })

  it('clear removes local + cloud state', async () => {
    const store = localMock({ [paidLocalKey('flag')]: JSON.stringify(record) })
    const cloud: Record<string, string> = { [PAID_CLOUD_KEY]: '{}' }
    clearPaidRecord(tgMock(cloud), 'flag', undefined, store)
    expect(readPaidRecord('flag', 999, store)).toBeNull()
    expect(cloud[PAID_CLOUD_KEY]).toBeUndefined()
  })

  it('editor persists before invoice, restores on mount/focus/activated, no double-pay', () => {
    const editor = readFileSync(new URL('../src/screens/Editor.tsx', import.meta.url), 'utf8')
    // Design restored from the persisted record at first render.
    expect(editor).toContain('readPaidRecord(preset.id, tgUserId)')
    // Persisted before openInvoice, so minimising mid-payment is safe.
    expect(editor.indexOf('savePaidRecord(ctx.tg, {')).toBeLessThan(editor.indexOf('openInvoice!'))
    // Restore checks: mount + focus + visibility + Telegram activated.
    expect(editor).toContain("ctx.tg?.onEvent?.('activated', restore)")
    expect(editor).toContain("window.addEventListener('focus', restore)")
    expect(editor).toContain("'pay-status'")
    // Existing same-design order is checked before a new invoice.
    expect(editor).toContain('Never double-charge the same design')
    // Made creation clears the record.
    expect(editor).toContain('clearPaidRecord(ctx.tg, preset.id, tgUserId)')
  })
})

describe('v8.14.4 admin live + inventory bar', () => {
  it('admin polls and refreshes on focus/activated, silently', () => {
    const admin = readFileSync(new URL('../src/components/AdminPanel.tsx', import.meta.url), 'utf8')
    expect(admin).toContain('window.setInterval(refresh, 10_000)')
    expect(admin).toContain("ctx.tg?.onEvent?.('activated', refresh)")
    expect(admin).toContain('load(pageRef.current, true)')
    // Draft price being typed survives a live refresh.
    expect(admin).toContain('editing ? draft : String(p.priceStars)')
  })

  it('inventory filters share the full bar width after Video removal', () => {
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
    expect(css).toContain('.inventory-page .glide-tabs .chip {')
    expect(css).toContain('flex: 1 1 0')
    const inventory = readFileSync(new URL('../src/screens/Inventory.tsx', import.meta.url), 'utf8')
    expect(inventory).toContain("['All', 'Stickers', 'Emoji', 'SVG']")
    expect(inventory).not.toContain("'Video'")
  })
})
