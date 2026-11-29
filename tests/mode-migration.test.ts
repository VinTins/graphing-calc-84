import { describe, expect, it } from 'vitest'
import { initialGraph } from '../src/graph-state'
import { initialMatrices } from '../src/matrix-state'
import { initialStats } from '../src/stats-state'
import { initialSolver } from '../src/solver-state'
import { initialPrograms } from '../src/program-state'
import { initialCas } from '../src/cas-state'
import { initialEngineering } from '../src/engineering-state'
import { initialPython } from '../src/python-state'
import { initialFormula, initialSessions } from '../src/m16-state'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { migrateSavedState, SCHEMA_VERSION } from '../src/migrations'
import { END } from '../src/templates'

function versionTwo(history: string[] = ['5', '→', 'A']) {
  const state = createCalculatorStore().state
  const { entryExplicit: _marker, ...modes } = state.modes
  return {
    schemaVersion: 2,
    slices: {
      modes: { ...modes, entry: 'CLASSIC', angle: 'DEGREE' },
      home: { ...state.home, input: ['1', '2', '+'], cursor: 2, insert: true,
        entries: [history], transcript: [{ tokens: history, result: '5' }] },
      memory: { ans: '5', variables: { A: '5' } },
      screen: state.screen,
    },
  }
}

describe('entry mode migrations', () => {
  it('switches inherited schema 2 Classic to MathPrint and preserves every other slice', () => {
    const previous = versionTwo()
    const upgraded = migrateSavedState(previous)
    expect(upgraded.schemaVersion).toBe(SCHEMA_VERSION)
    expect(upgraded.slices).toEqual({
      ...previous.slices,
      graph: initialGraph(),
      stats: initialStats(),
      matrix: initialMatrices(),
      solver: initialSolver(),
      program: initialPrograms(),
      cas: initialCas(),
      engineering: initialEngineering(),
      python: initialPython(),
      formula: initialFormula(),
      sessions: initialSessions(),
      modes: { ...previous.slices.modes, entry: 'MATHPRINT', entryExplicit: false },
    })
    expect(previous.slices.modes.entry).toBe('CLASSIC')
    const store = createCalculatorStore()
    store.restore(upgraded)
    expect(store.state.modes.angle).toBe('DEGREE')
    expect(store.state.home).toEqual({ ...previous.slices.home, hiddenBefore: 0 })
  })

  it('keeps schema 2 Classic when MathPrint history proves the user switched', () => {
    const previous = versionTwo(['2', 'mp:pow', '3', END])
    const store = createCalculatorStore()
    store.restore(previous)
    expect(store.state.modes).toMatchObject({ entry: 'CLASSIC', entryExplicit: true, angle: 'DEGREE' })
    expect(store.state.home).toEqual({ ...previous.slices.home, hiddenBefore: 0 })
  })

  it('records Classic only when the user confirms the entry row and keeps it on restore', () => {
    const store = createCalculatorStore()
    const calculator = new Calculator(store, { backup() {}, restore() {}, reset() {} }, () => undefined)
    const press = (...ids: string[]) => ids.forEach(id => calculator.press(id))
    press('mode', 'down', 'down', 'right', 'enter', 'clear')
    expect(store.state.modes).toMatchObject({ angle: 'DEGREE', entry: 'MATHPRINT', entryExplicit: false })
    press('mode', 'up', 'right')
    expect(store.state.modes.entryExplicit).toBe(false)
    press('enter', 'clear')
    expect(store.state.modes).toMatchObject({ entry: 'CLASSIC', entryExplicit: true })
    const restored = createCalculatorStore()
    restored.restore(JSON.parse(JSON.stringify(store.snapshot())))
    expect(restored.state.modes).toEqual(store.state.modes)
  })
})
