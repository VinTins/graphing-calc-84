import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { initialEngineering } from '../src/engineering-state'
import { SCHEMA_VERSION } from '../src/migrations'
import { openPersistence } from '../src/persistence'
import { initialFormula, initialSessions } from '../src/m16-state'
import { initialPython } from '../src/python-state'

const actions = { backup() {}, restore() {}, reset() {} }

describe('Engineering persistence', () => {
  it('migrates a version 16 backup and keeps all prior calculator state', async () => {
    const store = createCalculatorStore()
    const calculator = new Calculator(store, actions, () => undefined)
    for (const key of ['5', 'store', 'alpha', 'math', 'enter', '2', 'add', 'left', 'apps'])
      calculator.press(key)
    const saved = store.snapshot()
    const { engineering: _engineering, python: _python, formula: _formula, sessions: _sessions, ...slices } = saved.slices
    const target = createCalculatorStore()
    const disk = await openPersistence(target, { name: crypto.randomUUID() })

    disk.restore(JSON.stringify({ schemaVersion: 16, slices }))
    expect(target.snapshot()).toEqual({
      schemaVersion: SCHEMA_VERSION,
      slices: { ...slices, engineering: initialEngineering(), python: initialPython(),
        formula: initialFormula(), sessions: initialSessions() },
    })
    disk.close()
  })

  it('backs up drafts, submitted results and the open tool, then clears them on RAM reset', async () => {
    const store = createCalculatorStore()
    const calculator = new Calculator(store, actions, () => undefined)
    calculator.openEngineeringMenu()
    calculator.press('1')
    calculator.engineering.edit('V', '12')
    calculator.engineering.edit('R', '4')
    calculator.press('enter')
    calculator.engineering.edit('I', '2')
    const disk = await openPersistence(store, { name: crypto.randomUUID() })
    const backup = disk.backup()
    for (const key of ['second', 'mode', 'second', 'add', '1', '2']) calculator.press(key)
    expect(store.state.engineering).toEqual(initialEngineering())
    expect(store.state.screen).toEqual({ kind: 'home' })

    disk.restore(backup)
    expect(store.state.screen).toEqual({ kind: 'engineering', tool: 'ohm' })
    expect(store.state.engineering.drafts.ohm).toEqual({ V: '12', R: '4', I: '2', P: '' })
    expect(store.state.engineering.attempts.ohm?.fields).toEqual({ V: '12', R: '4', I: '', P: '' })
    disk.close()
  })

  it('rejects a corrupted Engineering field before changing any slice', async () => {
    const store = createCalculatorStore()
    const calculator = new Calculator(store, actions, () => undefined)
    calculator.engineering.open('ieee')
    calculator.engineering.edit('value', '0.1')
    const old = store.snapshot()
    const disk = await openPersistence(store, { name: crypto.randomUUID() })
    const corrupt = JSON.parse(disk.backup())
    corrupt.slices.engineering.drafts.ieee.precision = 'half'
    corrupt.slices.memory.ans = '100'
    expect(() => disk.restore(JSON.stringify(corrupt))).toThrow(/Invalid saved Engineering field/)
    expect(store.snapshot()).toEqual(old)
    disk.close()
  })
})
