import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  DEFAULT_FLOAT, DEFAULT_ROLLS, DENOMS,
  amount, countTotal, dollarsToCents, emptyCount, isEmpty, lineValue, money, picksToCount, rollValue, suggestPull,
  type CoinId, type Count, type Denom, type DenomId, type Line, type Pick, type Settings,
} from './money'

type Tab = 'float' | 'remaining'

interface Saved {
  float: Count
  remaining: Count
  machine: string
  settings: Settings
}

const STORAGE_KEY = 'macro-money-counter:v1'
const COIN_IDS = Object.keys(DEFAULT_ROLLS) as CoinId[]

const CHIP: Record<DenomId, string> = {
  '5c': 'var(--silver)', '10c': 'var(--silver)', '20c': 'var(--silver)', '50c': 'var(--silver)',
  '1': 'var(--brass)', '2': 'var(--brass)',
  '5': 'var(--note-5)', '10': 'var(--note-10)', '20': 'var(--note-20)', '50': 'var(--note-50)', '100': 'var(--note-100)',
}

const digits = (raw: string) => raw.replace(/\D/g, '').slice(0, 5)

function decimal(raw: string): string {
  let v = raw.replace(/[^\d.]/g, '')
  const dot = v.indexOf('.')
  if (dot >= 0) v = v.slice(0, dot + 1) + v.slice(dot + 1).replace(/\./g, '').slice(0, 2)
  return v.slice(0, 9)
}

/** $2.00 -> "$2", $2.50 -> "$2.50" */
const short = (cents: number) => (cents % 100 === 0 ? `$${cents / 100}` : money(cents))
const toDollars = (cents: number) => (cents / 100).toFixed(2)

function defaults(): Saved {
  return { float: emptyCount(), remaining: emptyCount(), machine: '', settings: { float: DEFAULT_FLOAT, rolls: { ...DEFAULT_ROLLS } } }
}

function cleanCount(raw: unknown): Count {
  const count = emptyCount()
  if (raw && typeof raw === 'object') {
    for (const d of DENOMS) {
      const line = (raw as Record<string, Partial<Line> | undefined>)[d.id]
      if (line) count[d.id] = { rolls: digits(String(line.rolls ?? '')), loose: digits(String(line.loose ?? '')) }
    }
  }
  return count
}

function load(): Saved {
  const base = defaults()
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (!raw || typeof raw !== 'object') return base
    const rolls = { ...base.settings.rolls }
    for (const id of COIN_IDS) {
      const v = raw.settings?.rolls?.[id]
      if (Number.isInteger(v) && v > 0) rolls[id] = v
    }
    const float = raw.settings?.float
    return {
      float: cleanCount(raw.float),
      remaining: cleanCount(raw.remaining),
      machine: typeof raw.machine === 'string' ? decimal(raw.machine) : '',
      settings: { float: Number.isInteger(float) && float >= 0 ? float : DEFAULT_FLOAT, rolls },
    }
  } catch {
    return base
  }
}

export default function App() {
  const [state, setState] = useState<Saved>(load)
  const [tab, setTab] = useState<Tab>('float')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const tabsRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch {
      // Private mode or storage full: the count still works, it just won't survive a reload.
    }
  }, [state])

  const { settings } = state
  const machine = dollarsToCents(state.machine)
  const floatTotal = countTotal(state.float, settings) + machine
  const over = floatTotal - settings.float
  const counted = !isEmpty(state.float) || machine > 0
  const remainingTotal = countTotal(state.remaining, settings)
  const drawer = remainingTotal + settings.float

  const picks = useMemo(
    () => (over > 0 ? suggestPull(state.float, settings, over) : []),
    [state.float, settings, over],
  )

  function switchTab(next: Tab) {
    setTab(next)
    // If the tab bar is pinned, jump to the top of the new count instead of its middle.
    const bar = tabsRef.current
    const workspace = bar?.parentElement
    if (!bar || !workspace) return
    const pinnedAt = parseFloat(getComputedStyle(bar).top) || 0
    const offset = workspace.getBoundingClientRect().top - pinnedAt
    if (offset < 0) window.scrollTo({ top: window.scrollY + offset })
  }

  return (
    <>
      <div className="backdrop" aria-hidden="true" />
      <div className="status-scrim" aria-hidden="true" />
      <div className="app">
        <header className="topbar">
          <div className="brand">
            <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="" width="30" height="30" />
            <span>Macro Money Counter</span>
          </div>
          <button className="icon-btn glass" type="button" onClick={() => setSettingsOpen(true)} aria-label="Float and roll settings">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" d="M4 7h10M18 7h2M4 17h4M12 17h8" />
              <circle cx="16" cy="7" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.8" />
              <circle cx="10" cy="17" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.8" />
            </svg>
          </button>
        </header>

        <Hero counted={counted} over={over} total={floatTotal} float={settings.float} />

        <div className="workspace">
          <div className="tabs glass" role="tablist" aria-label="Counts" ref={tabsRef}>
            <TabButton id="float" active={tab} onSelect={switchTab} label="Float count" total={floatTotal} />
            <TabButton id="remaining" active={tab} onSelect={switchTab} label="Remaining count" total={remainingTotal} />
          </div>

          <div className="panels">
            <section className="panel glass" id="panel-float" role="tabpanel" aria-labelledby="tab-float" data-active={tab === 'float'}>
              <PanelHead title="Float count" hint="Count everything in the till." />
              <CountTable
                count={state.float}
                settings={settings}
                onChange={float => setState(s => ({ ...s, float }))}
              />
              <label className="machine">
                <span>Counted by machine</span>
                <span className="prefixed">
                  <span aria-hidden="true">$</span>
                  <input
                    className="num"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0.00"
                    value={state.machine}
                    onFocus={e => e.currentTarget.select()}
                    onChange={e => setState(s => ({ ...s, machine: decimal(e.target.value) }))}
                  />
                </span>
              </label>
              <dl className="totals">
                <div className="grand"><dt>Total</dt><dd>{money(floatTotal)}</dd></div>
                <div><dt>Float</dt><dd>{money(settings.float)}</dd></div>
                <div className="variance" data-tone={!counted ? 'idle' : over < 0 ? 'warn' : 'ok'}>
                  <dt>Variance</dt><dd>{money(over)}</dd>
                </div>
              </dl>
            </section>

            <section className="panel glass" id="panel-remaining" role="tabpanel" aria-labelledby="tab-remaining" data-active={tab === 'remaining'}>
              <PanelHead title="Remaining count" hint="Count the cash you pulled out to bank." />
              <Suggestion
                counted={counted}
                over={over}
                picks={picks}
                hasMachine={machine > 0}
                onUse={p => setState(s => ({ ...s, remaining: picksToCount(p) }))}
              />
              <CountTable
                count={state.remaining}
                settings={settings}
                onChange={remaining => setState(s => ({ ...s, remaining }))}
              />
              <dl className="totals">
                <div><dt>Sub total</dt><dd>{money(remainingTotal)}</dd></div>
                <div><dt>Float</dt><dd>{money(settings.float)}</dd></div>
                <div className="grand"><dt>Total in drawer</dt><dd>{money(drawer)}</dd></div>
              </dl>
              <Balance counted={counted} remainingEmpty={isEmpty(state.remaining)} drawer={drawer} floatTotal={floatTotal} />
            </section>
          </div>
        </div>

        <Footer onReset={() => setState(s => ({ ...defaults(), settings: s.settings }))} />
      </div>

      <SettingsDialog
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSave={next => setState(s => ({ ...s, settings: next }))}
      />
    </>
  )
}

function Hero({ counted, over, total, float }: { counted: boolean; over: number; total: number; float: number }) {
  let tone: 'idle' | 'bank' | 'even' | 'short'
  let eyebrow: string
  let figure: number
  let note: string
  if (!counted) {
    tone = 'idle'
    eyebrow = 'To bank'
    figure = 0
    note = 'Enter the float count below to see what to bank.'
  } else if (over > 0) {
    tone = 'bank'
    eyebrow = 'To bank'
    figure = over
    note = `Till ${money(total)} · keep ${money(float)} float`
  } else if (over === 0) {
    tone = 'even'
    eyebrow = 'Right on float'
    figure = 0
    note = `Nothing to bank. The till holds exactly ${money(float)}.`
  } else {
    tone = 'short'
    eyebrow = 'Short of float'
    figure = -over
    note = `Till ${money(total)} is under the ${money(float)} float.`
  }
  return (
    <section className="hero glass" data-tone={tone} aria-label="Summary">
      <p className="eyebrow">{eyebrow}</p>
      <p className="figure" aria-live="polite">{money(figure)}</p>
      <p className="hero-note">{note}</p>
    </section>
  )
}

function TabButton({ id, active, onSelect, label, total }: {
  id: Tab; active: Tab; onSelect: (t: Tab) => void; label: string; total: number
}) {
  return (
    <button
      type="button"
      role="tab"
      id={`tab-${id}`}
      aria-controls={`panel-${id}`}
      aria-selected={active === id}
      className="tab"
      onClick={() => onSelect(id)}
    >
      <span className="tab-label">{label}</span>
      <span className="tab-amount">{money(total)}</span>
    </button>
  )
}

function PanelHead({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="panel-head">
      <h2>{title}</h2>
      <p>{hint}</p>
    </div>
  )
}

function CountTable({ count, settings, onChange }: { count: Count; settings: Settings; onChange: (c: Count) => void }) {
  const set = (id: DenomId, field: keyof Line, raw: string) =>
    onChange({ ...count, [id]: { ...count[id], [field]: digits(raw) } })

  return (
    <div className="count">
      <div className="grid head" aria-hidden="true">
        <span />
        <span>Rolls</span>
        <span>Loose</span>
        <span>Value</span>
      </div>
      {DENOMS.map(d => (
        <CountRow key={d.id} d={d} line={count[d.id]} settings={settings} onSet={(f, v) => set(d.id, f, v)} />
      ))}
    </div>
  )
}

function CountRow({ d, line, settings, onSet }: {
  d: Denom; line: Line; settings: Settings; onSet: (field: keyof Line, raw: string) => void
}) {
  const value = lineValue(line, d, settings)
  return (
    <div className="grid row" data-kind={d.kind} data-first-note={d.id === '5' || undefined}>
      <span className="denom" style={{ '--chip': CHIP[d.id] } as CSSProperties}>{d.label}</span>
      {d.kind === 'coin' ? (
        <NumField label={`${d.label} rolls`} placeholder={`${short(rollValue(settings, d))} roll`} value={line.rolls} onChange={v => onSet('rolls', v)} />
      ) : (
        <span className="no-rolls" aria-hidden="true" />
      )}
      <NumField label={`${d.label} loose`} placeholder="0" value={line.loose} onChange={v => onSet('loose', v)} />
      <span className="value" data-zero={value === 0}>{amount(value)}</span>
    </div>
  )
}

function NumField({ label, placeholder, value, onChange }: {
  label: string; placeholder: string; value: string; onChange: (v: string) => void
}) {
  return (
    <input
      className="num"
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      enterKeyHint="next"
      aria-label={label}
      placeholder={placeholder}
      value={value}
      onFocus={e => e.currentTarget.select()}
      onChange={e => onChange(e.target.value)}
    />
  )
}

function Suggestion({ counted, over, picks, hasMachine, onUse }: {
  counted: boolean; over: number; picks: Pick[] | null; hasMachine: boolean; onUse: (p: Pick[]) => void
}) {
  if (!counted) {
    return <div className="suggest" data-tone="idle"><p>Do the float count first and this will show what to pull out.</p></div>
  }
  if (over <= 0) {
    return (
      <div className="suggest" data-tone="idle">
        <p>{over === 0 ? 'Nothing to pull. The till is right on float.' : 'Nothing to pull. The till is under float.'}</p>
      </div>
    )
  }
  if (!picks) {
    return (
      <div className="suggest" data-tone="warn">
        <h3>Pull {money(over)} to bank</h3>
        <p>No exact mix of the counted notes and coins makes {money(over)}. Pull what you can and swap change from the safe for the rest.</p>
      </div>
    )
  }
  return (
    <div className="suggest">
      <h3>Pull {money(over)} to bank</h3>
      <p>Suggested, biggest notes first so the till keeps its change:</p>
      <ul className="chips">
        {picks.map(p => (
          <li key={`${p.id}-${p.kind}`} className="chip" style={{ '--chip': CHIP[p.id] } as CSSProperties}>
            {p.label}{p.kind === 'roll' ? ' roll' : ''} <span>× {p.qty}</span>
          </li>
        ))}
      </ul>
      <button type="button" className="btn" onClick={() => onUse(picks)}>Fill in remaining count</button>
      {hasMachine && <p className="fine">Machine-counted cash isn't included in suggestions.</p>}
    </div>
  )
}

function Balance({ counted, remainingEmpty, drawer, floatTotal }: {
  counted: boolean; remainingEmpty: boolean; drawer: number; floatTotal: number
}) {
  if (remainingEmpty || !counted) {
    return <p className="status" data-tone="idle">Total in drawer should match the float count total of {money(floatTotal)}.</p>
  }
  const diff = drawer - floatTotal
  if (diff === 0) {
    return (
      <p className="status" data-tone="good">
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M4 10.5l4 4 8-9" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        Balanced. Total in drawer matches the float count.
      </p>
    )
  }
  return (
    <p className="status" data-tone="warn">
      Total in drawer is {money(Math.abs(diff))} {diff > 0 ? 'over' : 'under'} the float count. Recount before banking.
    </p>
  )
}

function Footer({ onReset }: { onReset: () => void }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 3500)
    return () => clearTimeout(t)
  }, [armed])
  return (
    <footer className="foot">
      <button
        type="button"
        className="btn-ghost glass"
        data-armed={armed}
        onClick={() => {
          if (armed) {
            onReset()
            setArmed(false)
            window.scrollTo({ top: 0 })
          } else setArmed(true)
        }}
      >
        {armed ? 'Tap again to clear both counts' : 'Start new count'}
      </button>
      <small>Counts save on this device as you type.</small>
      <p className="credit">Powered by <strong>OzTech Solutions</strong></p>
    </footer>
  )
}

function SettingsDialog({ open, settings, onClose, onSave }: {
  open: boolean; settings: Settings; onClose: () => void; onSave: (s: Settings) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [float, setFloat] = useState('')
  const [rolls, setRolls] = useState<Record<CoinId, string>>({} as Record<CoinId, string>)

  function fill(from: Settings) {
    setFloat(toDollars(from.float))
    setRolls(Object.fromEntries(COIN_IDS.map(id => [id, toDollars(from.rolls[id])])) as Record<CoinId, string>)
  }

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (open && !el.open) {
      fill(settings)
      el.showModal()
    } else if (!open && el.open) el.close()
  }, [open])

  function save() {
    const next: Settings = { float: settings.float, rolls: { ...settings.rolls } }
    if (float.trim() !== '') next.float = dollarsToCents(float)
    for (const id of COIN_IDS) {
      const v = dollarsToCents(rolls[id] ?? '')
      if (v > 0) next.rolls[id] = v
    }
    onSave(next)
    onClose()
  }

  return (
    <dialog ref={ref} className="sheet" onClose={onClose} aria-labelledby="settings-title">
      <form
        className="sheet-body glass"
        onSubmit={e => {
          e.preventDefault()
          save()
        }}
      >
        <h2 id="settings-title">Settings</h2>

        <label className="field">
          <span>Till float</span>
          <span className="prefixed">
            <span aria-hidden="true">$</span>
            <input className="num" type="text" inputMode="decimal" value={float} onChange={e => setFloat(decimal(e.target.value))} />
          </span>
        </label>

        <h3>Coin roll values</h3>
        {DENOMS.filter(d => d.kind === 'coin').map(d => (
          <label className="field" key={d.id}>
            <span>
              <i className="pip" style={{ '--chip': CHIP[d.id] } as CSSProperties} aria-hidden="true" />
              {d.label} roll
            </span>
            <span className="prefixed">
              <span aria-hidden="true">$</span>
              <input
                className="num"
                type="text"
                inputMode="decimal"
                value={rolls[d.id as CoinId] ?? ''}
                onChange={e => setRolls(r => ({ ...r, [d.id]: decimal(e.target.value) }))}
              />
            </span>
          </label>
        ))}

        <div className="sheet-actions">
          <button type="button" className="link" onClick={() => fill({ float: DEFAULT_FLOAT, rolls: DEFAULT_ROLLS })}>
            Reset to defaults
          </button>
          <span className="spacer" />
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn">Save</button>
        </div>
      </form>
    </dialog>
  )
}
