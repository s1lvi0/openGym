// Sport done outside the app that stands for a planned cardio day (#753 follow-up): a run the watch
// saved (lib/activities.js, from Health Connect or Apple Health) counts as the week's planned "Run"
// routine, so "2 of 4 left this week" and the streak card's fraction do not ask for a run that was
// already run. Pure: the week's numbers in, credits out.
//
// The rules, kept narrow so nothing else moves:
//   - only a routine made of cardio of one sport stands for a sport ("Run · easy": its one exercise
//     is a run, lib/activities.js sportOfName on the exercise's name); a strength day never does,
//     and gym cardio (a treadmill, a bike erg) stays a workout, as sportOfName already says;
//   - one activity covers one planned day of its sport, and a day the app already logged a workout
//     of (that routine, this week) needs no cover;
//   - an activity counts from its own day on (`today`), like a workout does.
import { modeOf } from './history/modes.ts'
import { EXIDX } from './exercises.ts'
import { activitiesOf, sportOfName } from './activities.js'
import { weekKey } from './format.ts'

/** The sport a routine is when every exercise in it is cardio of one sport, else null. */
export function routineSport(r, index = EXIDX) {
  const ex = Array.isArray(r?.ex) ? r.ex.filter(Boolean) : []
  if (!ex.length) return null
  let sport = null
  for (const e of ex) {
    const mode = modeOf(e)
    if (mode !== 'cardio' && mode !== 'distance') return null
    const s = sportOfName(index?.[e.id]?.n || e.name || '')
    if (!s || (sport && s !== sport)) return null
    sport = s
  }
  return sport
}

const routineIdsOf = w => (Array.isArray(w?.routineIds) && w.routineIds.length ? w.routineIds : w?.routineId ? [w.routineId] : [])

/**
 * How many of the week's planned cardio days an activity of their sport stands for.
 * `days`: the week's planned days, each the routine ids planned on it (S.week's values, already
 * narrowed to routines that exist). `ws`/`week`: the week (lib/format.ts weekKey).
 */
export function activityCredits(S, { days, ws, week, today, index = EXIDX }) {
  const routines = Array.isArray(S?.routines) ? S.routines : []
  const byId = id => routines.find(r => r && r.id === id)
  const thisWeek = (Array.isArray(S?.workouts) ? S.workouts : []).filter(w => w && weekKey(w.d, ws) === week)
  const loggedIds = new Set(thisWeek.flatMap(routineIdsOf))
  // The sport each still-open planned day asks for: a day of one routine, a cardio one of one sport,
  // not already done in the app this week.
  const open = {}
  for (const ids of days || []) {
    if (!Array.isArray(ids) || ids.length !== 1) continue
    const sport = routineSport(byId(ids[0]), index)
    if (!sport || loggedIds.has(ids[0])) continue
    open[sport] = (open[sport] || 0) + 1
  }
  if (!Object.keys(open).length) return 0
  let credits = 0
  for (const a of activitiesOf(S)) {
    if (weekKey(a.d, ws) !== week || a.d > today || !(open[a.sport] > 0)) continue
    open[a.sport] -= 1
    credits += 1
  }
  return credits
}

/** Whether an activity on `day` stands for routine `id` (a cardio routine of that sport). */
export function activityCovers(S, id, day, index = EXIDX) {
  const r = (Array.isArray(S?.routines) ? S.routines : []).find(x => x && x.id === id)
  const sport = routineSport(r, index)
  return !!sport && activitiesOf(S).some(a => a.d === day && a.sport === sport)
}
