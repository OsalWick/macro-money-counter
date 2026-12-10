// Cash-up maths. Everything is done in whole cents to avoid floating point drift.

export type DenomId =
  | '5c' | '10c' | '20c' | '50c' | '1' | '2'
  | '5' | '10' | '20' | '50' | '100'

export interface Denom {
  id: DenomId
  label: string
  cents: number
  kind: 'coin' | 'note'
}

// Same order as the store cash-up screen, so numbers transfer across row by row.
export const DENOMS: Denom[] = [
  { id: '5c', label: '5c', cents: 5, kind: 'coin' },
  { id: '10c', label: '10c', cents: 10, kind: 'coin' },
  { id: '20c', label: '20c', cents: 20, kind: 'coin' },
  { id: '50c', label: '50c', cents: 50, kind: 'coin' },
  { id: '1', label: '$1', cents: 100, kind: 'coin' },
  { id: '2', label: '$2', cents: 200, kind: 'coin' },
  { id: '5', label: '$5', cents: 500, kind: 'note' },
  { id: '10', label: '$10', cents: 1000, kind: 'note' },
  { id: '20', label: '$20', cents: 2000, kind: 'note' },
  { id: '50', label: '$50', cents: 5000, kind: 'note' },
  { id: '100', label: '$100', cents: 10000, kind: 'note' },
]

export type CoinId = '5c' | '10c' | '20c' | '50c' | '1' | '2'

// Australian standard bank coin rolls.
export const DEFAULT_ROLLS: Record<CoinId, number> = {
  '5c': 200,
  '10c': 400,
  '20c': 400,
  '50c': 1000,
  '1': 2000,
  '2': 5000,
}

export const DEFAULT_FLOAT = 15000

export interface Line {
  rolls: string
  loose: string
}

export type Count = Record<DenomId, Line>

export interface Settings {
  float: number
  rolls: Record<CoinId, number>
}

export function emptyCount(): Count {
  const count = {} as Count
  for (const d of DENOMS) count[d.id] = { rolls: '', loose: '' }
  return count
}

export function toInt(raw: string): number {
  const n = parseInt(raw, 10)
  return Number.isFinite(n) && n > 0 ? n : 0
}

/** "12.5" -> 1250. Anything unparseable is 0. */
export function dollarsToCents(raw: string): number {
  const n = parseFloat(raw)
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0
}

export function rollValue(settings: Settings, d: Denom): number {
  return d.kind === 'coin' ? settings.rolls[d.id as CoinId] : 0
}

export function lineValue(line: Line, d: Denom, settings: Settings): number {
  const rolls = d.kind === 'coin' ? toInt(line.rolls) * rollValue(settings, d) : 0
  return rolls + toInt(line.loose) * d.cents
}

export function countTotal(count: Count, settings: Settings): number {
  return DENOMS.reduce((sum, d) => sum + lineValue(count[d.id], d, settings), 0)
}

export function isEmpty(count: Count): boolean {
  return DENOMS.every(d => !count[d.id].rolls && !count[d.id].loose)
}

const aud = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' })
const plain = new Intl.NumberFormat('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const money = (cents: number) => aud.format(cents / 100)
export const amount = (cents: number) => plain.format(cents / 100)

export interface Pick {
  id: DenomId
  label: string
  kind: 'loose' | 'roll'
  qty: number
}

// Largest suggestion we'll compute. Way beyond any real till, keeps memory bounded.
export const MAX_SUGGEST = 500_000

/**
 * Finds cash to pull from the till that adds up to exactly `target` cents.
 * Prefers big notes first, then loose coins, and only breaks into rolls last,
 * so the float keeps its change. Returns null when no exact combination exists.
 */
export function suggestPull(count: Count, settings: Settings, target: number): Pick[] | null {
  if (target <= 0) return []
  if (target > MAX_SUGGEST) return null

  interface Unit { id: DenomId; label: string; kind: 'loose' | 'roll'; value: number; available: number }
  const units: Unit[] = []
  const desc = [...DENOMS].reverse()
  for (const d of desc) {
    if (d.kind === 'note') units.push({ id: d.id, label: d.label, kind: 'loose', value: d.cents, available: toInt(count[d.id].loose) })
  }
  for (const d of desc) {
    if (d.kind === 'coin') units.push({ id: d.id, label: d.label, kind: 'loose', value: d.cents, available: toInt(count[d.id].loose) })
  }
  for (const d of desc) {
    if (d.kind === 'coin') units.push({ id: d.id, label: d.label, kind: 'roll', value: rollValue(settings, d), available: toInt(count[d.id].rolls) })
  }
  const usable = units.filter(u => u.available > 0 && u.value > 0)

  // reach[i][s] = 1 when s cents can be made from usable[i..]. Bounded knapsack, O(target) per unit.
  const n = usable.length
  const reach: Uint8Array[] = new Array(n + 1)
  reach[n] = new Uint8Array(target + 1)
  reach[n][0] = 1
  const used = new Int32Array(target + 1)
  for (let i = n - 1; i >= 0; i--) {
    const { value, available } = usable[i]
    const next = reach[i + 1]
    const cur = new Uint8Array(target + 1)
    for (let s = 0; s <= target; s++) {
      if (next[s]) {
        cur[s] = 1
        used[s] = 0
      } else if (s >= value && cur[s - value] && used[s - value] < available) {
        cur[s] = 1
        used[s] = used[s - value] + 1
      }
    }
    reach[i] = cur
  }
  if (!reach[0][target]) return null

  // Walk forward taking as many of each preferred unit as still leaves a solvable remainder.
  const picks: Pick[] = []
  let rem = target
  for (let i = 0; i < n && rem > 0; i++) {
    const u = usable[i]
    for (let k = Math.min(u.available, Math.floor(rem / u.value)); k >= 0; k--) {
      if (reach[i + 1][rem - k * u.value]) {
        if (k > 0) picks.push({ id: u.id, label: u.label, kind: u.kind, qty: k })
        rem -= k * u.value
        break
      }
    }
  }
  return picks
}

/** Turns a suggestion into a Remaining Count. */
export function picksToCount(picks: Pick[]): Count {
  const count = emptyCount()
  for (const p of picks) {
    const line = count[p.id]
    if (p.kind === 'roll') line.rolls = String(p.qty)
    else line.loose = String(p.qty)
  }
  return count
}
