import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  countTotal, dollarsToCents, emptyCount, picksToCount, suggestPull,
  DEFAULT_FLOAT, DEFAULT_ROLLS, type Count, type Settings,
} from '../src/money.ts'

const settings: Settings = { float: DEFAULT_FLOAT, rolls: { ...DEFAULT_ROLLS } }

function make(lines: Partial<Record<keyof Count, [rolls: number, loose: number]>>): Count {
  const c = emptyCount()
  for (const [id, [rolls, loose]] of Object.entries(lines)) {
    c[id as keyof Count] = { rolls: rolls ? String(rolls) : '', loose: loose ? String(loose) : '' }
  }
  return c
}

// The reference cash-up screenshot.
const floatCount = make({
  '5c': [0, 37], '10c': [0, 3], '20c': [0, 16], '50c': [0, 8], '1': [0, 12], '2': [0, 18],
  '5': [0, 12], '10': [0, 3], '20': [0, 1],
})
const remainingCount = make({
  '5c': [0, 1], '10c': [0, 1], '20c': [0, 1], '2': [0, 1], '5': [0, 1], '10': [0, 1],
})

test('float count matches the reference screen', () => {
  assert.equal(countTotal(floatCount, settings), 16735)
  assert.equal(countTotal(floatCount, settings) - settings.float, 1735)
})

test('remaining count matches the reference screen', () => {
  const sub = countTotal(remainingCount, settings)
  assert.equal(sub, 1735)
  assert.equal(sub + settings.float, 16735)
})

test('machine-counted cash adds to the total', () => {
  assert.equal(countTotal(floatCount, settings) + dollarsToCents('12.40'), 17975)
})

test('rolls use Australian bank roll values', () => {
  const c = make({ '5c': [1, 0], '10c': [1, 0], '20c': [1, 0], '50c': [1, 0], '1': [1, 0], '2': [1, 0] })
  assert.equal(countTotal(c, settings), 200 + 400 + 400 + 1000 + 2000 + 5000)
})

test('suggestion reproduces the reference remaining count', () => {
  const picks = suggestPull(floatCount, settings, 1735)
  assert.ok(picks)
  assert.deepEqual(picksToCount(picks), remainingCount)
})

test('suggestion is never more than what is in the till', () => {
  const picks = suggestPull(floatCount, settings, 1735)!
  for (const p of picks) {
    const line = floatCount[p.id]
    assert.ok(p.qty <= Number(p.kind === 'roll' ? line.rolls : line.loose))
  }
})

test('suggestion backtracks when greedy would fail', () => {
  // 60c with one 50c and three 20c: greedy takes the 50c and gets stuck.
  const c = make({ '50c': [0, 1], '20c': [0, 3] })
  const picks = suggestPull(c, settings, 60)
  assert.deepEqual(picks, [{ id: '20c', label: '20c', kind: 'loose', qty: 3 }])
})

test('suggestion keeps rolls until loose cash runs out', () => {
  const c = make({ '1': [1, 25] })
  assert.deepEqual(suggestPull(c, settings, 2000), [{ id: '1', label: '$1', kind: 'loose', qty: 20 }])
  const short = make({ '1': [1, 5] })
  assert.deepEqual(suggestPull(short, settings, 2000), [{ id: '1', label: '$1', kind: 'roll', qty: 1 }])
})

test('no suggestion when the exact amount cannot be made', () => {
  assert.equal(suggestPull(make({ '20': [0, 2] }), settings, 1000), null)
})

test('nothing to pull when on or under float', () => {
  assert.deepEqual(suggestPull(floatCount, settings, 0), [])
  assert.deepEqual(suggestPull(floatCount, settings, -500), [])
})
