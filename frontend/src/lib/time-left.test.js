// The time a workout in progress still has to go (lib/time-left.js): work, rests by the screen's
// rules, the chain's count-ins and the clocks running now.
import { describe, expect, it } from 'vitest'
import { timeLeftSec, setWorkSec, minutesLeft, MANUAL_REP_SEC } from './time-left.js'

const hold = (sec, extra = {}) => ({ sec, w: 0, done: false, ...extra })
const reps = (r, extra = {}) => ({ r, w: 0, done: false, ...extra })
const timed = (id, sets, target = {}, extra = {}) => ({ id, target: { mode: 'time', ...target }, sets, ...extra })
const lifts = (id, sets, target = {}, extra = {}) => ({ id, target: { mode: 'reps', ...target }, sets, ...extra })
const S = (entries, extra = {}) => ({ restSec: 90, active: { id: 'w', cur: 0, entries }, ...extra })

describe('one set’s work', () => {
  it('times a hold by its seconds, and a reps set by its tempo or a few seconds a rep', () => {
    expect(setWorkSec(S([]), { target: {} }, hold(30), 'time')).toEqual({ work: 30, countIn: 0 })
    expect(setWorkSec(S([]), { target: { tempo: '3-1-1-0' } }, reps(10), 'reps')).toEqual({ work: 50, countIn: 0 })
    expect(setWorkSec(S([]), { target: {} }, reps(10), 'reps')).toEqual({ work: 10 * MANUAL_REP_SEC, countIn: 0 })
  })
  it('uses the Play mode’s own clock, with its count-in, when reps run by themselves', () => {
    expect(setWorkSec(S([], { autoReps: true }), { target: {} }, reps(10), 'reps')).toEqual({ work: 30, countIn: 3 })
    expect(setWorkSec(S([], { autoHolds: true }), { target: {} }, hold(20), 'time')).toEqual({ work: 20, countIn: 3 })
  })
  it('gives a set with no reps to count a fixed guess, and cardio its minutes', () => {
    expect(setWorkSec(S([]), { target: { reps: 'max' } }, reps('max'), 'reps').work).toBe(40)
    expect(setWorkSec(S([]), { target: { min: 12 } }, {}, 'cardio').work).toBe(720)
  })
})

describe('the time left', () => {
  it('adds work and the rests between sets, and nothing after the last set', () => {
    // 3 × 30 s with 60 s rests: 90 s of work and two rests.
    expect(timeLeftSec(S([timed('plank', [hold(30), hold(30), hold(30)], { restSec: 60 })]))).toBe(90 + 120)
  })
  it('counts only the sets still open', () => {
    expect(timeLeftSec(S([timed('plank', [hold(30, { done: true }), hold(30), hold(30)], { restSec: 60 })]))).toBe(60 + 60)
    expect(timeLeftSec(S([timed('plank', [hold(30, { done: true })])]))).toBe(0)
  })
  it('rests into the next exercise after an exercise’s last set', () => {
    const w = S([timed('plank', [hold(30)], { restSec: 45 }), lifts('squat', [reps(10)], { restSec: 60 })])
    expect(timeLeftSec(w)).toBe(30 + 45 + 10 * MANUAL_REP_SEC)
  })
  it('falls back to the profile’s rest, and to none with the timer off', () => {
    expect(timeLeftSec(S([timed('plank', [hold(30), hold(30)])]))).toBe(60 + 90)
    expect(timeLeftSec(S([timed('plank', [hold(30), hold(30)])], { restSec: 0 }))).toBe(60)
  })
  it('runs a superset round by round: its gap between members, one rest after each round', () => {
    const w = S([
      timed('a', [hold(20), hold(20)], { restSec: 60 }, { sg: 'g' }),
      timed('b', [hold(20), hold(20)], { restSec: 30, sgGap: 5 }, { sg: 'g' }),
    ])
    // Round 1: a, gap, b, rest 60 (the longest); round 2: a, gap, b.
    expect(timeLeftSec(w)).toBe(20 + 5 + 20 + 60 + 20 + 5 + 20)
  })
  it('counts the 3, 2, 1 before each set the chain starts', () => {
    expect(timeLeftSec(S([timed('plank', [hold(30), hold(30)], { restSec: 60 })], { autoHolds: true }))).toBe(60 + 60 + 6)
  })
  it('the two sides of a hold pause for the switch, not the whole rest', () => {
    const w = S([timed('side', [hold(20, { side: 'L' }), hold(20, { side: 'R' })], { restSec: 60, side: true })])
    expect(timeLeftSec(w)).toBe(20 + 10 + 20)
  })
  it('adds what is left of the rest running now, and of the hold in progress instead of its whole set', () => {
    const w = S([timed('plank', [hold(30, { done: true }), hold(30)], { restSec: 60 })])
    expect(timeLeftSec(w, { timer: { endsAt: 25_000, total: 60 } }, 0)).toBe(25 + 30)
    expect(timeLeftSec(w, { work: { endsAt: 12_000, total: 30, owner: { idx: 0, i: 1 } } }, 0)).toBe(12)
    expect(timeLeftSec(w, { timer: { ready: true, endsAt: 0 } }, 5_000)).toBe(30)
    expect(timeLeftSec(w, { timer: { paused: true, left: 40 } }, 0)).toBe(70)
  })
  it('is nothing without a workout', () => {
    expect(timeLeftSec({})).toBe(0)
    expect(timeLeftSec({ active: null })).toBe(0)
  })
})

describe('the minutes shown', () => {
  it('rounds up, so the last seconds still say 1 min', () => {
    expect(minutesLeft(0)).toBe(0)
    expect(minutesLeft(1)).toBe(1)
    expect(minutesLeft(60)).toBe(1)
    expect(minutesLeft(61)).toBe(2)
  })
})
