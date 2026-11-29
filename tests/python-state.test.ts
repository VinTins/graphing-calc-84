import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { initialFormula, initialSessions } from '../src/m16-state'
import { SCHEMA_VERSION } from '../src/migrations'
import { openPersistence } from '../src/persistence'
import { currentScript, editScriptList, initialPython, replacePythonScript } from '../src/python-state'

describe('Python script state', () => {
  it('creates, renames and deletes scripts without losing the code or input', () => {
    const first = editScriptList(initialPython(), 'create', 'lesson.py')
    const source = 'print(input())'
    const draft = replacePythonScript(first, 'lesson', { source, input: 'hello' })
    const second = editScriptList(draft, 'create', 'another')
    const renamed = editScriptList(second, 'rename', 'practice')
    expect(currentScript(renamed)?.name).toBe('practice')
    expect(currentScript(editScriptList(renamed, 'delete'))).toEqual({
      name: 'lesson', source, input: 'hello', output: null,
    })
    expect(editScriptList(draft, 'delete')).toEqual(initialPython())
    expect(() => editScriptList(draft, 'create', 'Lesson')).toThrow(/already exists/)
    expect(() => editScriptList(draft, 'create', '../../file')).toThrow(/Start the name/)
  })

  it('migrates a version 17 backup and keeps all prior state including Engineering', async () => {
    const original = createCalculatorStore()
    const calc = new Calculator(original, { backup() {}, restore() {}, reset() {} }, () => undefined)
    calc.openEngineeringMenu()
    calc.press('7')
    calc.engineering.edit('value', '0.1')
    calc.press('enter')
    const { python: _python, formula: _formula, sessions: _sessions, ...slices } = original.snapshot().slices

    const target = createCalculatorStore()
    const disk = await openPersistence(target, { name: crypto.randomUUID() })
    disk.restore(JSON.stringify({ schemaVersion: 17, slices }))
    expect(target.snapshot()).toEqual({ schemaVersion: SCHEMA_VERSION,
      slices: { ...slices, python: initialPython(), formula: initialFormula(), sessions: initialSessions() } })
    disk.close()
  })

  it('restores scripts, input, output and the open screen, validates backups and clears Python on RAM reset', async () => {
    const store = createCalculatorStore()
    const script = editScriptList(initialPython(), 'create', 'example')
    store.patch({
      screen: { kind: 'python' },
      python: {
        ...replacePythonScript(script, 'example', { source: 'print(input())', input: '9',
          output: { kind: 'done', text: '9\n' } }),
        view: 'output',
      },
    })
    const disk = await openPersistence(store, { name: crypto.randomUUID() })
    const backup = disk.backup()
    const expected = store.snapshot()
    const calc = new Calculator(store, { backup() {}, restore() {}, reset() {} }, () => undefined)
    for (const key of ['second', 'mode', 'second', 'add', '1', '2']) calc.press(key)
    expect(store.state.python).toEqual(initialPython())
    expect(store.state.screen).toEqual({ kind: 'home' })
    disk.restore(backup)
    expect(store.snapshot()).toEqual(expected)

    const invalid = JSON.parse(backup)
    invalid.slices.python.selected = 'missing'
    invalid.slices.memory.ans = '42'
    expect(() => disk.restore(JSON.stringify(invalid))).toThrow(/Invalid saved Python selection/)
    expect(store.snapshot()).toEqual(expected)
    disk.close()
  })
})
