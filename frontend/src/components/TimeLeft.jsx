import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { timeLeftSec, minutesLeft } from '../lib/time-left.js'

// "· ~25 min left" in the workout header (lib/time-left.js): what the sets still open, their
// rests and the clocks running now add up to. Its own component, so a rest ticking re-renders
// only this. Nothing when nothing is left to time.
export default function TimeLeft() {
  const S = useStore(s => s.S)
  const timer = useUI(s => s.timer)
  const work = useUI(s => s.work)
  const countIn = useUI(s => s.countIn)
  let min = 0
  try { min = minutesLeft(timeLeftSec(S, { timer, work, countIn })) } catch { min = 0 }
  if (!(min > 0)) return null
  return <span className="whdr-left"> · {t('~{0} min left', min)}</span>
}
