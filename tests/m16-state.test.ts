import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { reopenSession } from '../src/m16-apps'
import { changeSessions, initialFormula, initialSessions, selectedSession } from '../src/m16-state'
import { SCHEMA_VERSION } from '../src/migrations'
import { openPersistence } from '../src/persistence'
import { editScriptList } from '../src/python-state'

const actions = { backup() {}, restore() {}, reset() {} }

describe('formula and session persistence', () => {
  it('migrates a version 18 backup without losing Home, Python or memory', async () => {
    const source = createCalculatorStore()
    const calc = new Calculator(source, actions, () => undefined)
    for (const key of ['2', 'add', '3', 'enter', '4', 'add', 'left']) calc.press(key)
    source.patch({ python: editScriptList(source.state.python, 'create', 'saved') })
    const { formula: _formula, sessions: _sessions, ...slices } = source.snapshot().slices
    const target = createCalculatorStore()
    const disk = await openPersistence(target, { name: crypto.randomUUID() })
    disk.restore(JSON.stringify({ schemaVersion: 18, slices }))
    expect(target.snapshot()).toEqual({ schemaVersion: SCHEMA_VERSION,
      slices: { ...slices, formula: initialFormula(), sessions: initialSessions() } })
    disk.close()
  })

  it('reopens a copy of Home history with both answers and preserves current variables', () => {
    const store = createCalculatorStore()
    const calc = new Calculator(store, actions, () => undefined)
    for (const key of ['2', 'enter', 'clear', 'clear', '5', 'add', 'left']) calc.press(key)
    const original = store.state.home
    const snapshot = () => ({ home: store.state.home, answer: { ans: '2' }, casAns: 'x+2' })
    const saved = changeSessions(store.state.sessions, 'save', '  Physics  ', snapshot)
    expect(selectedSession(saved)?.name).toBe('Physics')
    expect(() => changeSessions(saved, 'save', 'physics', snapshot)).toThrow('already exists')
    const renamed = changeSessions(saved, 'rename', 'Motion notes', snapshot)
    store.patch({ sessions: renamed, memory: { ans: '9', variables: { A: '9' } },
      cas: { ans: 'x+9', bindings: { y: { name: 'y', expression: '7' } } } })
    reopenSession(store)
    expect(store.state.home).toEqual(original)
    expect(store.state.home).not.toBe(original)
    expect(store.state.memory).toEqual({ ans: '2', variables: { A: '9' } })
    expect(store.state.cas).toEqual({ ans: 'x+2', bindings: { y: { name: 'y', expression: '7' } } })
    calc.press('3')
    expect(selectedSession(store.state.sessions)?.home).toEqual(original)
    expect(changeSessions(renamed, 'delete', '', snapshot)).toEqual(initialSessions())
  })

  it('backs up formula and sessions, clears them on RAM reset and rejects invalid replacements atomically', async () => {
    const store = createCalculatorStore()
    const calc = new Calculator(store, actions, () => undefined)
    calc.press('9')
    calc.press('enter')
    const sessions = changeSessions(store.state.sessions, 'save', 'Current', () => ({
      home: store.state.home, answer: { ans: store.state.memory.ans },
    }))
    const formula = initialFormula()
    formula.fields[2].value = '9.8'
    store.patch({ formula, sessions, screen: { kind: 'formulas' } })
    const expected = store.snapshot()
    const disk = await openPersistence(store, { name: crypto.randomUUID() })
    const backup = disk.backup()
    for (const key of ['second', 'mode', 'second', 'add', '1', '2']) calc.press(key)
    expect(store.state.formula).toEqual(initialFormula())
    expect(store.state.sessions).toEqual(initialSessions())
    disk.restore(backup)
    expect(store.snapshot()).toEqual(expected)
    const invalid = JSON.parse(backup)
    invalid.slices.formula.fields[0].unit = 's'
    expect(() => disk.restore(JSON.stringify(invalid))).toThrow('Invalid saved formula field')
    invalid.slices.formula.fields[0].unit = 'm/s'
    invalid.slices.sessions.items[0].home.cursor = 1000
    expect(() => disk.restore(JSON.stringify(invalid))).toThrow()
    expect(store.snapshot()).toEqual(expected)
    disk.close()
  })
})
