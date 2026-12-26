import type { Ctx } from '../app/types'
import { PresetBrowser } from './Home'

/* Preset library (v8.12.0): same All | Free | Paid tabs, category
   menu and pagination as Create — one shared browse state, so
   both screens always agree and back from the editor restores the
   exact place. Lazy-loaded. */

export function PresetsScreen({ ctx }: { ctx: Ctx }) {
  return (
    <section className="page">
      <div className="page-head">
        <p>Pre-made animations with your text or logo inside. Tap one to customise.</p>
      </div>
      <PresetBrowser ctx={ctx} />
    </section>
  )
}
