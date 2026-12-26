import { useEffect, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import type { Ctx } from '../app/types'
import { Sheet } from './Sheet'
import { Spinner, Switch, TelegramStar } from './ui'

/* Owner admin panel (v8.13.0). Rendered only when the server
   catalog verified this Telegram user against ADMIN_TELEGRAM_IDS;
   every read/write re-checks server-side (403 otherwise), so hiding
   the row is UX, not the security boundary. Toggles/prices persist
   in Vercel Blob via /api/preset admin actions and merge over code
   defaults for every user. Stats read the Blob payment-stats file
   (written by the future Stars payment flow); empty until then.
   No payment lock yet — this only controls tagging/pricing. */

type AdminPreset = {
  id: string
  name: string
  category: string
  paid: boolean
  priceStars: number
}

type AdminStats = {
  sales: number
  totalStars: number
  unlocks: number
  unlocksByPreset: Record<string, number>
  recentPayments: Array<{
    id?: string
    presetId?: string
    presetName?: string
    stars?: number
    username?: string
    createdAt?: string
  }>
}

const EMPTY_STATS: AdminStats = {
  sales: 0, totalStars: 0, unlocks: 0, unlocksByPreset: {}, recentPayments: [],
}

export function AdminPanel({ ctx, onClose }: { ctx: Ctx; onClose: () => void }) {
  const [rows, setRows] = useState<AdminPreset[]>([])
  const [draftPrices, setDraftPrices] = useState<Record<string, string>>({})
  const [stats, setStats] = useState<AdminStats>(EMPTY_STATS)
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    fetch('/api/preset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...ctx.authHeaders() },
      body: JSON.stringify({ action: 'admin-get' }),
    }).then(async r => {
      const data = await r.json().catch(() => ({})) as {
        error?: string; presets?: AdminPreset[]; stats?: AdminStats
      }
      if (!r.ok) throw new Error(data.error || 'Admin panel could not load.')
      return data
    }).then(data => {
      if (!alive) return
      const presets = Array.isArray(data.presets) ? data.presets : []
      setRows(presets)
      setDraftPrices(Object.fromEntries(presets.map(p => [p.id, String(p.priceStars)])))
      setStats(data.stats ?? EMPTY_STATS)
    }).catch((e: unknown) => {
      if (alive) setError(e instanceof Error ? e.message : 'Admin panel could not load.')
    }).finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const save = async (row: AdminPreset, paid: boolean, priceStars: number) => {
    if (busyId) return
    setBusyId(row.id)
    setError('')
    try {
      await ctx.updatePresetPricing(row.id, paid, priceStars)
      setRows(prev => prev.map(p => (p.id === row.id ? { ...p, paid, priceStars } : p)))
      setDraftPrices(prev => ({ ...prev, [row.id]: String(priceStars) }))
      ctx.setNotice(`${row.name} is now ${paid ? `paid · ${priceStars} Stars` : 'free'}.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Admin update failed.')
    } finally {
      setBusyId('')
    }
  }

  const paidCount = rows.filter(r => r.paid).length
  return (
    <Sheet label="Admin panel" title="Admin" className="admin-sheet" onClose={onClose}>
      <p className="admin-intro">
        <ShieldCheck size={16} aria-hidden="true" />
        Owner only. Free/Paid and Stars prices apply for every user.
        Payment lock is not on yet — paid presets still create free.
      </p>
      {loading ? (
        <div className="admin-loading"><Spinner size={20} /> Loading admin…</div>
      ) : error && !rows.length ? (
        <p className="admin-error" role="alert">{error}</p>
      ) : (
        <>
          <div className="admin-stats" aria-label="Payment stats">
            <div className="stat"><strong>{stats.sales}</strong><small>Sales</small></div>
            <div className="stat">
              <strong className="admin-stars-total"><TelegramStar size={16} />{stats.totalStars}</strong>
              <small>Stars earned</small>
            </div>
            <div className="stat"><strong>{stats.unlocks}</strong><small>Unlocks</small></div>
          </div>
          {stats.recentPayments.length ? (
            <div className="admin-recent">
              <h3>Recent payments</h3>
              {stats.recentPayments.slice(0, 8).map((payment, i) => (
                <div key={payment.id ?? i} className="admin-recent-row">
                  <span>{payment.presetName || payment.presetId || 'Preset'}
                    {payment.username ? ` · @${payment.username}` : ''}</span>
                  <span className="admin-recent-stars">
                    <TelegramStar size={13} />{payment.stars ?? 0}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="admin-empty">No payments yet — sales, Stars and unlocks will appear here.</p>
          )}
          <h3 className="admin-list-head">
            Animations <small>{paidCount} paid · {rows.length - paidCount} free</small>
          </h3>
          {error && <p className="admin-error" role="alert">{error}</p>}
          <div className="admin-list">
            {rows.map(row => {
              const draft = draftPrices[row.id] ?? String(row.priceStars)
              const draftPrice = Math.floor(Number(draft))
              const priceChanged = draftPrice !== row.priceStars
              const priceValid = Number.isFinite(draftPrice) && draftPrice >= 1 && draftPrice <= 100000
              const unlocks = stats.unlocksByPreset[row.id] ?? 0
              return (
                <div key={row.id} className="admin-row">
                  <span className="row-text admin-row-text">
                    <strong>{row.name}</strong>
                    <small>{row.paid ? 'Paid' : 'Free'}{unlocks ? ` · ${unlocks} unlocks` : ''}</small>
                  </span>
                  <label className="admin-price">
                    <TelegramStar size={14} />
                    <input
                      aria-label={`${row.name} price in Telegram Stars`}
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={draft}
                      disabled={busyId === row.id}
                      onChange={e => setDraftPrices(prev => ({
                        ...prev, [row.id]: e.target.value.replace(/[^0-9]/g, '').slice(0, 6),
                      }))}
                    />
                  </label>
                  {priceChanged && (
                    <button type="button" className="admin-save" disabled={!priceValid || busyId === row.id}
                      onClick={() => void save(row, row.paid, draftPrice)}>
                      {busyId === row.id ? <Spinner size={14} /> : 'Save'}
                    </button>
                  )}
                  <Switch
                    label={`${row.name} paid`}
                    checked={row.paid}
                    onChange={next => void save(row, next, priceValid ? draftPrice : row.priceStars)}
                  />
                </div>
              )
            })}
          </div>
        </>
      )}
    </Sheet>
  )
}
