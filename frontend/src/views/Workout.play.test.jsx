// @vitest-environment happy-dom
// The Play mode on the real workout screen and store (lib/auto-holds.js, Reps sets run by
// themselves): one Start and the workout runs, a hold, its rest, a set of reps on the clock of
// its tempo, ticked with its reps, its rest, the next set; Done ending a set early; the setting
// off leaving reps to the hand; and a set restarted keeping its reps.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Workout from './Workout.jsx'
import RestTimer from '../components/RestTimer.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'

vi.mock('../lib/sound.js', () => ({ prepareAudio: vi.fn(), beep: vi.fn(), chime: vi.fn(), vibrate: vi.fn(), alertBuzz: vi.fn(), unlock: vi.fn(), queueTones: vi.fn(() => () => {}) }))
vi.mock('../lib/api.js', () => ({ api: vi.fn(() => Promise.resolve({})), appBase: () => '/' }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const clone = value => JSON.parse(JSON.stringify(value))
const REST = 20
const plank = (n = 1) => ({ id: '1001', target: { mode: 'time', sets: n, sec: 10, restSec: REST }, sets: Array.from({ length: n }, () => ({ sec: 10, w: 0, done: false })) })
const lunge = (n = 2, target = {}) => ({ id: '1581', target: { mode: 'reps', sets: n, reps: 10, restSec: REST, ...target }, sets: Array.from({ length: n }, () => ({ r: 10, w: 0, done: false })) })

let root, container

function renderWorkout(entries, over = {}) {
  const S = clone(DEF)
  S.sound = true
  S.autoHolds = true
  S.autoReps = true
  Object.assign(S, over)
  S.active = { id: 'play-test', d: '2026-12-17', start: Date.now(), routineId: null, name: 'Play', bw: null, cur: 0, entries }
  useStore.setState({ S, user: null })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<MemoryRouter><Workout /><RestTimer /></MemoryRouter>))
}
const entriesNow = () => useStore.getState().S.active.entries
const doneOf = (idx = 0) => entriesNow()[idx].sets.map(s => s.done)
const wait = ms => act(() => { vi.advanceTimersByTime(ms) })
const playButton = () => container.querySelector('#timer.play button')
const play = () => act(() => playButton().click())

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null, countIn: null })
  root = null
  container = null
})
afterEach(() => {
  if (root) act(() => root.unmount())
  if (container) container.remove()
  useUI.getState().stopCountIn()
  useUI.getState().stopRest()
  useUI.getState().stopWork()
  vi.clearAllTimers()
  vi.useRealTimers()
})

describe('Play: reps sets that run by themselves', () => {
  it('offers Start for the first set, and runs a hold, reps at their tempo and the rests after one tap', () => {
    renderWorkout([plank(1), lunge(2, { tempo: '2-0-1-0' })])
    expect(playButton()).not.toBeNull()
    play()
    expect(useUI.getState().countIn).toMatchObject({ owner: { idx: 0, i: 0 } })
    wait(3000 + 10_000)
    expect(doneOf(0)).toEqual([true])
    expect(useUI.getState().timer).toMatchObject({ total: REST })
    wait(REST * 1000)
    expect(useUI.getState().countIn).toMatchObject({ owner: { idx: 1, i: 0, reps: 10, repSec: 3 } })
    expect(useStore.getState().S.active.cur).toBe(1)
    wait(3000)
    expect(useUI.getState().work).toMatchObject({ auto: true, total: 30, owner: { reps: 10 } })
    expect(container.querySelector('#timer.working .lbl').textContent).toContain('1')
    wait(30_000)
    expect(doneOf(1)).toEqual([true, false])
    expect(entriesNow()[1].sets[0].r).toBe(10)
    expect(entriesNow()[1].sets[0].sec).toBeUndefined()
    wait(REST * 1000 + 3000 + 30_000)
    expect(doneOf(1)).toEqual([true, true])
    expect(useUI.getState().countIn).toBeNull()
    expect(useUI.getState().work).toBeNull()
  })

  it('takes three seconds a rep without a tempo, and Done ends the set early, ticked with its reps', () => {
    renderWorkout([lunge(2)])
    play()
    wait(3000)
    expect(useUI.getState().work).toMatchObject({ total: 30 })
    wait(12_000)
    act(() => useUI.getState().finishWorkEarly())
    expect(doneOf()).toEqual([true, false])
    expect(entriesNow()[0].sets[0].r).toBe(10)
    expect(useUI.getState().timer).toMatchObject({ total: REST })
  })

  it('fills an empty reps cell with the reps the set asked for', () => {
    const e = lunge(1)
    delete e.sets[0].r
    renderWorkout([e])
    play()
    wait(3000 + 30_000)
    expect(doneOf()).toEqual([true])
    expect(entriesNow()[0].sets[0].r).toBe(10)
  })

  it('leaves reps to the hand with the setting off: no Start for them, the chain stops before them', () => {
    renderWorkout([plank(1), lunge(1)], { autoReps: false })
    play()
    wait(3000 + 10_000 + REST * 1000 + 5000)
    expect(doneOf(0)).toEqual([true])
    expect(doneOf(1)).toEqual([false])
    expect(useUI.getState().work).toBeNull()
    expect(useUI.getState().countIn).toBeNull()
  })

  it('Restart takes a reps set back to its count-in, still a reps set', () => {
    renderWorkout([lunge(1)])
    play()
    wait(3000 + 5000)
    act(() => useUI.getState().restartHold())
    expect(useUI.getState().countIn).toMatchObject({ owner: { reps: 10, repSec: 3 } })
    wait(3000 + 30_000)
    expect(doneOf()).toEqual([true])
    expect(entriesNow()[0].sets[0].sec).toBeUndefined()
  })

  it('says in the header about how long the workout has left, and less as it goes', () => {
    renderWorkout([lunge(2)])
    // Two sets of 10 reps at 3 s, their count-ins and one rest of 20 s: 86 s, so ~2 min.
    expect(container.querySelector('.whdr-left').textContent).toContain('~2 min left')
    play()
    wait(3000 + 30_000 + REST * 1000)
    expect(container.querySelector('.whdr-left').textContent).toContain('~1 min left')
    wait(3000 + 30_000)
    expect(container.querySelector('.whdr-left')).toBeNull()
  })

  it('Stop auto ends the chain for the rest of the workout', () => {
    renderWorkout([lunge(2)])
    play()
    wait(3000)
    act(() => useUI.getState().stopAuto())
    wait(30_000)
    expect(doneOf()).toEqual([true, false])
    wait(REST * 1000 + 5000)
    expect(useUI.getState().countIn).toBeNull()
    expect(playButton()).toBeNull()
  })
})
