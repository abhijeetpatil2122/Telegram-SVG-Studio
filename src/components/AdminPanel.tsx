import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, RefreshCw, ShieldCheck, Undo2 } from 'lucide-react'
import type { Ctx } from '../app/types'
import { Spinner, Switch, TelegramStar } from './ui'

/* Owner admin PAGE (v8.14.0, was a sheet). Rendered only when the
   server catalog verified this Telegram user against
   ADMIN_TELEGRAM_IDS; every read/write/refund re-checks
   server-side (403 otherwise). Stats aggregate append-only Blob
   order records written by the Stars payment flow. */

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
    orderId?: string
    presetId?: string
    presetName?: string
    stars?: number
    username?: string
    createdAt?: string
    status?: string
    chargeId?: string
  }>
  totalTransactions?: number
  paymentPage?: number
  paymentPageSize?: number
  paymentTotalPages?: number
}

const EMPTY_STATS: AdminStats = {
  sales: 0, totalStars: 0, unlocks: 0, unlocksByPreset: {}, recentPayments: [],
}

export function AdminScreen({ ctx }: { ctx: Ctx }) {
  const [rows, setRows] = useState<AdminPreset[]>([])
  const [draftPrices, setDraftPrices] = useState<Record<string, string>>({})
  const [stats, setStats] = useState<AdminStats>(EMPTY_STATS)
  const [loading, setLoading] = useState(true)
  const [ownerFree, setOwnerFree] = useState(ctx.ownerFreeCreation)
  const [ownerFreeBusy, setOwnerFreeBusy] = useState(false)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [manualChargeId, setManualChargeId] = useState('')
  const [manualUserId, setManualUserId] = useState('')
  const [manualBusy, setManualBusy] = useState(false)

  const pageRef = useRef(1)
  const load = useCallback(async (paymentPage = 1, silent = false) => {
    pageRef.current = paymentPage
    if (!silent) setLoading(true)
    try {
      const response = await fetch('/api/preset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...ctx.authHeaders() },
        body: JSON.stringify({ action: 'admin-get', paymentPage }),
      })
      const data = await response.json().catch(() => ({})) as {
        error?: string; presets?: AdminPreset[]; stats?: AdminStats; ownerFreeCreation?: boolean
      }
      if (typeof data.ownerFreeCreation === 'boolean') setOwnerFree(data.ownerFreeCreation)
      if (!response.ok) throw new Error(data.error || 'Admin page could not load.')
      const presets = Array.isArray(data.presets) ? data.presets : []
      setRows(prev => {
        // Live refresh must not clobber a price being typed: a
        // draft that differs from the previously loaded row is
        // the owner's edit and survives the poll.
        setDraftPrices(drafts => Object.fromEntries(presets.map(p => {
          const before = prev.find(r => r.id === p.id)
          const draft = drafts[p.id]
          const editing = before && draft !== undefined && draft !== String(before.priceStars)
          return [p.id, editing ? draft : String(p.priceStars)]
        })))
        return presets
      })
      setStats(data.stats ?? EMPTY_STATS)
      setError('')
    } catch (e) {
      // A silent live refresh failing (offline blip) keeps the
      // last good stats on screen instead of flashing an error.
      if (!silent) setError(e instanceof Error ? e.message : 'Admin page could not load.')
    } finally {
      if (!silent) setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { void load() }, [load])
  // Live admin (v8.14.4): stats/history/refund state refresh on a
  // poll and whenever the app regains focus / Telegram reactivates
  // it, so a new payment or refund shows without manual refresh.
  useEffect(() => {
    const refresh = () => { void load(pageRef.current, true) }
    const timer = window.setInterval(refresh, 10_000)
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', onVisible)
    ctx.tg?.onEvent?.('activated', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', onVisible)
      ctx.tg?.offEvent?.('activated', refresh)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load])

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

  const refund = async (orderId: string) => {
    if (busyId) return
    setBusyId(orderId)
    setError('')
    try {
      const response = await fetch('/api/preset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...ctx.authHeaders() },
        body: JSON.stringify({ action: 'admin-refund', orderId }),
      })
      const data = await response.json().catch(() => ({})) as { error?: string }
      if (!response.ok) throw new Error(data.error || 'Refund failed.')
      ctx.setNotice('Stars refunded to the buyer.')
      await load(stats.paymentPage ?? 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Refund failed.')
    } finally {
      setBusyId('')
    }
  }

  const manualRefund = async () => {
    const chargeId = manualChargeId.trim()
    if (!chargeId || manualBusy) return
    setManualBusy(true)
    setError('')
    try {
      const response = await fetch('/api/preset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...ctx.authHeaders() },
        body: JSON.stringify({
          action: 'admin-refund', chargeId,
          ...(manualUserId.trim() ? { userId: Number(manualUserId.trim()) } : {}),
        }),
      })
      const data = await response.json().catch(() => ({})) as { error?: string }
      if (!response.ok) throw new Error(data.error || 'Refund failed.')
      ctx.setNotice('Stars refunded to the buyer.')
      setManualChargeId('')
      setManualUserId('')
      await load(stats.paymentPage ?? 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Refund failed.')
    } finally {
      setManualBusy(false)
    }
  }

  const paidCount = rows.filter(r => r.paid).length
  const maxUnlocks = Math.max(1, ...Object.values(stats.unlocksByPreset))
  const topPresets = rows
    .map(row => ({ row, unlocks: stats.unlocksByPreset[row.id] ?? 0 }))
    .sort((a, b) => b.unlocks - a.unlocks)
  return (
    <section className="page admin-page">
      <div className="page-head">
        <p className="admin-intro">
          <ShieldCheck size={16} aria-hidden="true" />
          Owner only. Paid presets charge Stars per creation; preview
          stays free. Price/paid changes apply live for all users.
        </p>
      </div>
      {loading && !rows.length ? (
        <div className="card grouped-card"><div className="admin-loading"><Spinner size={20} /> Loading admin…</div></div>
      ) : error && !rows.length ? (
        <p className="admin-error" role="alert">{error}</p>
      ) : (
        <>
          <div className="card grouped-card">
            <div className="switch-row admin-owner-free">
              <span>
                Free creation for me
                <small>{ownerFree
                  ? 'On — you create paid presets free as owner.'
                  : 'Off — you pay the real Stars price like a user, to test payments. Refund yourself below.'}</small>
              </span>
              <Switch label="Free creation for me" checked={ownerFree}
                onChange={next => {
                  if (ownerFreeBusy) return
                  setOwnerFreeBusy(true); setError('')
                  ctx.setOwnerFreeCreation(next)
                    .then(() => {
                      setOwnerFree(next)
                      ctx.setNotice(next
                        ? 'Owner free creation on.'
                        : 'Owner free creation off — paid presets now charge you Stars.')
                    })
                    .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Admin update failed.'))
                    .finally(() => setOwnerFreeBusy(false))
                }} />
            </div>
          </div>

          <div className="card grouped-card">
            <h2 className="group-head admin-head-row">
              Payment stats
              <button type="button" className="admin-refresh" onClick={() => void load()}
                disabled={loading} aria-label="Refresh admin stats">
                {loading ? <Spinner size={15} /> : <RefreshCw size={15} />}
              </button>
            </h2>
            <div className="admin-stats" aria-label="Payment stats">
              <div className="stat"><strong>{stats.sales}</strong><small>Sales</small></div>
              <div className="stat">
                <strong className="admin-stars-total"><TelegramStar size={16} />{stats.totalStars}</strong>
                <small>Stars earned</small>
              </div>
              <div className="stat"><strong>{stats.unlocks}</strong><small>Unlocks</small></div>
            </div>
            <div className="admin-bars" aria-label="Unlocks by preset">
              {topPresets.map(({ row, unlocks }) => (
                <div key={row.id} className="admin-bar-row">
                  <span className="admin-bar-name">{row.name}</span>
                  <span className="admin-bar-track" aria-hidden="true">
                    <span className="admin-bar-fill" style={{ transform: `scaleX(${unlocks / maxUnlocks})` }} />
                  </span>
                  <span className="admin-bar-count">{unlocks}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="card grouped-card">
            <h2 className="group-head">Recent payments</h2>
            {stats.recentPayments.length ? (
              <div className="admin-recent">
                {stats.recentPayments.map((payment, i) => (
                  <div key={payment.orderId ?? i} className="admin-recent-row">
                    <span className="row-text">
                      <strong>{payment.presetName || payment.presetId || 'Preset'}</strong>
                      <small>
                        {payment.username ? `@${payment.username} · ` : ''}
                        {payment.status === 'refunded' ? 'Refunded' : 'Paid'}
                        {payment.createdAt ? ` · ${new Date(payment.createdAt).toLocaleDateString()}` : ''}
                      </small>
                    </span>
                    <span className="admin-recent-stars">
                      <TelegramStar size={13} />{payment.stars ?? 0}
                    </span>
                    {payment.orderId && payment.status !== 'refunded' && (
                      <button type="button" className="admin-refund-btn"
                        aria-label={`Refund ${payment.presetName || 'payment'}`}
                        title="Refund Stars"
                        disabled={busyId === payment.orderId}
                        onClick={() => void refund(payment.orderId!)}>
                        {busyId === payment.orderId ? <Spinner size={16} /> : <Undo2 size={17} />}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="admin-empty">No payments yet — sales, Stars and unlocks will appear here.</p>
            )}
            {(stats.totalTransactions ?? 0) > 0 && (
              <div className="admin-history-foot">
                <span>
                  {stats.totalTransactions} transactions · kept indefinitely ·{' '}
                  page {stats.paymentPage ?? 1} of {stats.paymentTotalPages ?? 1}
                </span>
                <span className="admin-pager">
                  <button type="button" aria-label="Previous payments page"
                    disabled={loading || (stats.paymentPage ?? 1) <= 1}
                    onClick={() => void load((stats.paymentPage ?? 1) - 1)}>
                    <ChevronLeft size={17} />
                  </button>
                  <button type="button" aria-label="Next payments page"
                    disabled={loading || (stats.paymentPage ?? 1) >= (stats.paymentTotalPages ?? 1)}
                    onClick={() => void load((stats.paymentPage ?? 1) + 1)}>
                    <ChevronRight size={17} />
                  </button>
                </span>
              </div>
            )}
          </div>

          <div className="card grouped-card">
            <h2 className="group-head">Manual refund</h2>
            <div className="admin-manual-refund">
              <div className="admin-manual-row">
                <input className="text-input" value={manualChargeId}
                  placeholder="Telegram transaction id"
                  aria-label="Telegram transaction id for manual refund"
                  autoCapitalize="off" autoCorrect="off" spellCheck={false}
                  onChange={e => setManualChargeId(e.target.value)} />
                <button type="button" className="admin-manual-btn"
                  aria-label="Refund by transaction id" title="Refund by transaction id"
                  disabled={!manualChargeId.trim() || manualBusy}
                  onClick={() => void manualRefund()}>
                  {manualBusy ? <Spinner size={16} /> : <Undo2 size={17} />}
                </button>
              </div>
              <input className="text-input" value={manualUserId} inputMode="numeric"
                placeholder="Buyer Telegram user id (only if not in history above)"
                aria-label="Buyer Telegram user id for manual refund"
                onChange={e => setManualUserId(e.target.value.replace(/[^0-9]/g, ''))} />
              <p className="hint">Paste the charge/transaction id from Telegram. If it is in the history above, that is enough.</p>
            </div>
          </div>

          <div className="card grouped-card">
            <h2 className="group-head">
              Animations <small className="admin-list-head">{paidCount} paid · {rows.length - paidCount} free</small>
            </h2>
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
                      <small>{row.paid ? 'Paid per creation' : 'Free'}{unlocks ? ` · ${unlocks} unlocks` : ''}</small>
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
          </div>
        </>
      )}
    </section>
  )
}
