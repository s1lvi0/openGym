// How long the workout in progress still has to go, roughly (the "~25 min left" of the workout
// header). Pure: the workout, the profile's settings and the clocks running now in, seconds out.
//
// It adds up what is left as the workout screen would run it:
//   - each open set's work: a timed set its seconds, a reps set its reps at the exercise's tempo
//     (lib/tempo.js), else GUIDED_REP_SEC a rep when reps run by themselves (the Play mode) and
//     MANUAL_REP_SEC when they are done by hand, a cardio set its minutes;
//   - the rest after it, with the same rules the screen uses (lib/supersetFlow.js): the set's own
//     rest, a warm-up's shorter one, the exercise's or the profile's; a superset resting once per
//     round, with its gap between members; the rest into the next exercise; nothing after the
//     very last set;
//   - the 3, 2, 1 before a set the chain starts by itself (lib/auto-holds.js);
//   - and whatever is left of the rest, the hold or the count-in running now.
// It is an estimate: a set lifted slower than its tempo, a longer break or a pause all move it,
// and it corrects itself as sets get ticked, since it only ever counts what is left.
import { supersetUnits, modeOf } from './history.ts'
import { isWarmupRow, isSideSet } from './workout-model.ts'
import { restSecFor, warmupRestSecFor, ownSetRest, transitionRestFor, supersetGapFor, sideRestFor } from './supersetFlow.js'
import { pyramidRestFor } from './pyramid.js'
import { COUNT_IN_SEC, DEFAULT_HOLD_SEC, GUIDED_REP_SEC, autoHoldsFor, autoRepsFor, guidedRepsPlan } from './auto-holds.js'
import { tempoOf, repSec } from './tempo.js'

/** Seconds a rep takes when the sets are done by hand and the exercise has no tempo. */
export const MANUAL_REP_SEC = 4
/** A reps set with no number of reps to count (an AMRAP "max", an empty row): about this long. */
export const OPEN_SET_SEC = 40
/** The pause between the two sides of a timed hold (views/Workout.jsx SWITCH_SIDES_SEC). */
export const SWITCH_SIDES_SEC = 10

const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0)

/**
 * The seconds one set's work takes: `{ work, countIn }`, countIn being the 3 s before a set the
 * chain starts by itself. `mode` is the exercise's (reps, time, cardio, distance).
 */
export function setWorkSec (S, entry, row, mode) {
  const target = (entry && entry.target) || {}
  const sides = isSideSet(row) ? 2 : 1
  if (mode === 'time') {
    const sec = num(!row?.done && row?.planSec) || num(row?.sec) || num(target.sec) || DEFAULT_HOLD_SEC
    return { work: sec * sides, countIn: autoHoldsFor(S, target) ? COUNT_IN_SEC * sides : 0 }
  }
  if (mode === 'cardio') {
    const min = num(row?.min) || num(target.min) || num(target.minutes)
    return { work: min > 0 ? min * 60 : 10 * 60, countIn: 0 }
  }
  if (mode === 'distance') return { work: 5 * 60, countIn: 0 }
  // Reps: the Play mode's own clock when it runs them, else the tempo, else a few seconds a rep.
  const auto = autoRepsFor(S, target)
  const g = sides === 1 && auto ? guidedRepsPlan(row, target) : null
  if (g) return { work: g.plan, countIn: COUNT_IN_SEC }
  const reps = Math.round(num(row?.r) || num(target.reps))
  if (!(reps > 0)) return { work: OPEN_SET_SEC, countIn: 0 }
  const per = repSec(tempoOf(target, row)) || (auto ? GUIDED_REP_SEC : MANUAL_REP_SEC)
  return { work: reps * per, countIn: 0 }
}

/** The rest the screen starts after set `i` of entry `idx` while the exercise goes on. */
function restBetweenSets (S, entries, unit, idx, i) {
  const e = entries[idx]
  const setRest = { idx, sec: pyramidRestFor(e.target, e.sets, i) }
  const work = restSecFor(entries, unit, S.restSec, setRest)
  return ownSetRest(e.sets[i]) ?? warmupRestSecFor(e, i, work, S.warmupRestSec)
}

/** The rest after the last set of a unit, into the next exercise. */
function restIntoNext (S, entries, unit, idx, i) {
  const own = ownSetRest(entries[idx].sets[i])
  if (own != null) return own
  const into = transitionRestFor(entries, unit, S.nextRestSec)
  return into ?? restSecFor(entries, unit, S.restSec, { idx, sec: pyramidRestFor(entries[idx].target, entries[idx].sets, i) })
}

/**
 * Seconds the workout in progress (S.active) still has to go. `ui`: the clocks running now,
 * { timer, work, countIn } as store/useUI.js holds them, and `now`. 0 with nothing left.
 */
export function timeLeftSec (S, ui = {}, now = Date.now()) {
  const A = S && S.active
  if (!A || !Array.isArray(A.entries)) return 0
  const entries = A.entries
  const modeAt = idx => {
    const e = entries[idx]
    return e ? modeOf({ ...(e.target || {}), id: e.id }) : 'reps'
  }
  const open = idx => (entries[idx]?.sets || []).map((s, i) => (s && !s.done ? i : -1)).filter(i => i >= 0)
  const units = supersetUnits(entries).filter(u => u.some(idx => open(idx).length))
  const running = ui.work && ui.work.owner ? ui.work.owner : null
  let sec = 0

  units.forEach((unit, n) => {
    const lastUnit = n === units.length - 1
    // The sets this unit still asks for, in the order the screen runs them: an exercise's sets
    // one after another, a superset's members round by round.
    const order = []
    if (unit.length === 1) {
      for (const i of open(unit[0])) order.push({ idx: unit[0], i })
    } else {
      const lists = unit.map(open)
      const rounds = Math.max(...lists.map(l => l.length))
      for (let r = 0; r < rounds; r++) unit.forEach((idx, m) => { if (lists[m][r] != null) order.push({ idx, i: lists[m][r], round: r, member: m }) })
    }
    const gap = unit.length > 1 ? supersetGapFor(entries, unit) : 0
    order.forEach((st, k) => {
      const e = entries[st.idx]
      const row = e.sets[st.i]
      const mode = modeAt(st.idx)
      const { work, countIn } = setWorkSec(S, e, row, mode)
      // The set the hold or the reps clock is on right now: only what is left of it.
      const isRunning = running && running.idx === st.idx && running.i === st.i
      const counting = ui.countIn?.owner && ui.countIn.owner.idx === st.idx && ui.countIn.owner.i === st.i
      sec += isRunning ? 0 : work + (counting ? 0 : countIn)
      const next = order[k + 1]
      if (!next) { if (!lastUnit) sec += restIntoNext(S, entries, unit, st.idx, st.i); return }
      if (unit.length > 1 && next.round === st.round) { sec += gap; return }
      // The two sides of a timed hold: the short switch pause, not the set's rest.
      if (unit.length === 1 && mode === 'time' && !isWarmupRow(row) && row?.side === 'L' && next && e.sets[next.i]?.side === 'R') {
        const restAfter = restBetweenSets(S, entries, unit, st.idx, st.i)
        sec += sideRestFor(e.target, { timed: true, restAfter, switchSec: SWITCH_SIDES_SEC, ownSec: ownSetRest(row) }) ?? 0
        return
      }
      sec += restBetweenSets(S, entries, unit, st.idx, st.i)
    })
  })

  // The clocks running now: what is left of the rest, the hold and the count-in.
  const left = c => (c ? (c.paused ? num(c.left) : Math.max(0, (num(c.endsAt) - now) / 1000)) : 0)
  if (ui.timer && !ui.timer.ready) sec += left(ui.timer)
  if (running) sec += left(ui.work)
  if (ui.countIn) sec += left(ui.countIn)
  return Math.max(0, Math.round(sec))
}

/** The minutes to show: whole minutes, rounded up, so "1 min" until the very end. */
export const minutesLeft = sec => (sec > 0 ? Math.ceil(sec / 60) : 0)
