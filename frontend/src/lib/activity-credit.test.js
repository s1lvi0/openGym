// A run the watch saved stands for the week's planned run (lib/activity-credit.js), in the streak
// card's fraction (lib/queue.ts weekTally) and in "2 of 4 left this week" (lib/week-left.js).
import { describe, expect, it } from 'vitest'
import { routineSport, activityCredits, activityCovers } from './activity-credit.js'
import { weekTally } from './queue.ts'
import { workoutsLeft } from './week-left.js'

const INDEX = { 0: { n: 'run' }, 1: { n: 'push-up' }, 2: { n: 'treadmill' }, 3: { n: 'cycling' } }
const run = { id: 'r-run', name: 'Run easy', ex: [{ id: '0', min: 25, speed: 8 }] }
const run2 = { id: 'r-run2', name: 'Run fast', ex: [{ id: '0', min: 28, speed: 8 }] }
const gym = { id: 'r-gym', name: 'Home 1', ex: [{ id: '1', sets: 3, reps: 10 }] }
const tread = { id: 'r-tread', name: 'Treadmill', ex: [{ id: '2', min: 20, speed: 9 }] }
const act = (d, sport = 'run', extra = {}) => ({ d, sport, min: 33, src: 'hc', _ts: 1, ...extra })

describe('which routine stands for a sport', () => {
  it('a cardio routine of one sport, by its exercise', () => {
    expect(routineSport(run, INDEX)).toBe('run')
    expect(routineSport({ ex: [{ id: '3', min: 30 }] }, INDEX)).toBe('ride')
  })
  it('never a strength day, gym cardio, a mix or an empty routine', () => {
    expect(routineSport(gym, INDEX)).toBeNull()
    expect(routineSport(tread, INDEX)).toBeNull()
    expect(routineSport({ ex: [{ id: '0', min: 10 }, { id: '1', sets: 3, reps: 10 }] }, INDEX)).toBeNull()
    expect(routineSport({ ex: [] }, INDEX)).toBeNull()
  })
})

describe('credits for the week', () => {
  // Week of Monday 2026-12-14 (weekStart 1).
  const S = extra => ({ routines: [run, run2, gym, tread], workouts: [], activities: {}, weekStart: 1, ...extra })
  const opts = { days: [['r-gym'], ['r-run'], ['r-run2']], ws: 1, week: '2026-12-14', today: '2026-12-17', index: INDEX }

  it('one run activity covers one planned run day', () => {
    expect(activityCredits(S({ activities: { a: act('2026-12-15') } }), opts)).toBe(1)
  })
  it('two runs cover two run days, a third earns nothing more', () => {
    const acts = { a: act('2026-12-15'), b: act('2026-12-16'), c: act('2026-12-17') }
    expect(activityCredits(S({ activities: acts }), opts)).toBe(2)
  })
  it('a run day already done in the app needs no cover', () => {
    const s = S({ activities: { a: act('2026-12-15') }, workouts: [{ d: '2026-12-15', routineId: 'r-run' }, { d: '2026-12-16', routineId: 'r-run2' }] })
    expect(activityCredits(s, opts)).toBe(0)
  })
  it('other sports, other weeks, days ahead and removed entries do not count', () => {
    const acts = { a: act('2026-12-15', 'ride'), b: act('2026-12-08'), c: act('2026-12-19'), d: { _ts: 2 } }
    expect(activityCredits(S({ activities: acts }), opts)).toBe(0)
  })
  it('says whether an activity covers a routine on a day', () => {
    const s = S({ activities: { a: act('2026-12-15') } })
    expect(activityCovers(s, 'r-run', '2026-12-15', INDEX)).toBe(true)
    expect(activityCovers(s, 'r-run', '2026-12-16', INDEX)).toBe(false)
    expect(activityCovers(s, 'r-gym', '2026-12-15', INDEX)).toBe(false)
  })
})

describe('the week counts it (with the real exercise library: 0685 is "run")', () => {
  const realRun = { id: 'c1', name: 'Corsa 1', ex: [{ id: '0685', min: 25, speed: 8 }] }
  const realRun2 = { id: 'c2', name: 'Corsa 2', ex: [{ id: '0685', min: 28, speed: 8 }] }
  const home1 = { id: 'h1', name: 'Casa 1', ex: [{ id: '0662', sets: 4, reps: 8 }] }
  const home2 = { id: 'h2', name: 'Casa 2', ex: [{ id: '0662', sets: 3, reps: 10 }] }
  const base = {
    routines: [home1, realRun, home2, realRun2], weekStart: 1,
    week: { 1: ['h1'], 2: ['c1'], 4: ['h2'], 5: ['c2'] },
    workouts: [{ id: 'w1', d: '2026-12-14', routineId: 'h1', start: 1, end: 2 }],
  }
  it('the run from the watch on Tuesday is done: 2 of 4 left, not 3', () => {
    const S = { ...base, activities: { hc: act('2026-12-15') } }
    expect(weekTally(S, '2026-12-17')).toEqual({ done: 2, planned: 4 })
    expect(workoutsLeft(S, '2026-12-17')).toMatchObject({ left: 2, of: 4, done: 2 })
  })
  it('without it the week reads as before', () => {
    expect(weekTally({ ...base, activities: {} }, '2026-12-17')).toEqual({ done: 1, planned: 4 })
  })
  it('a run from the watch today covers today’s planned run', () => {
    const S = { ...base, workouts: [...base.workouts, { id: 'w2', d: '2026-12-17', routineId: 'h2' }], activities: { a: act('2026-12-15'), b: act('2026-12-18') } }
    expect(workoutsLeft(S, '2026-12-18')).toMatchObject({ left: 0, of: 4, done: 4 })
  })
})
