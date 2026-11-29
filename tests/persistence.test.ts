import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { describe, expect, it, vi } from 'vitest'
import { initialGraph } from '../src/graph-state'
import { initialEngineering } from '../src/engineering-state'
import { initialPython } from '../src/python-state'
import { initialFormula, initialSessions } from '../src/m16-state'
import { initialMatrices } from '../src/matrix-state'
import { initialStats } from '../src/stats-state'
import { initialSolver } from '../src/solver-state'
import { initialPrograms } from '../src/program-state'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { openPersistence, SAVE_DELAY } from '../src/persistence'
import { SCHEMA_VERSION } from '../src/migrations'
import { initialModes } from '../src/modes'
import { StateStore } from '../src/state-store'

const actions = { backup() {}, restore() {}, reset() {} }
const databaseName = () => crypto.randomUUID()

describe('whole-store saves', () => {
  it.each(['second', 'alpha', 'lock'])('restores exact editing state and clears %s', async modifier => {
    const name = databaseName()
    const store = createCalculatorStore()
    const disk = await openPersistence(store, { name })
    const calculator = new Calculator(store, actions, () => undefined)
    const taps = ['5', 'store', 'alpha', 'math', 'enter', '1', '2', 'add', 'left', 'second', 'delete']
    taps.forEach(tap => calculator.press(tap))
    if (modifier === 'lock') calculator.press('second')
    calculator.press(modifier === 'second' ? 'second' : 'alpha')
    expect(calculator.modifier).toBe(modifier)
    expect(await disk.flush()).toBe(true)
    disk.close()

    const reopened = createCalculatorStore()
    const result = await openPersistence(reopened, { name })
    expect(reopened.snapshot()).toEqual(store.snapshot())
    expect(reopened.state.home).toMatchObject({ input: ['1', '2', '+'], cursor: 2, insert: true })
    expect(reopened.state.memory).toEqual({ ans: '5', variables: { A: '5' } })
    expect(new Calculator(reopened, actions, () => undefined).modifier).toBe('normal')
    expect(JSON.parse(result.backup()).slices).not.toHaveProperty('modifier')
    result.close()
  })

  it('automatically includes newly registered slices in a backup round trip', async () => {
    const newSlice = {
      initial: () => ({ flag: false }),
      read(value: unknown) { return value as { flag: boolean } },
    }
    const store = new StateStore({ feature: newSlice })
    const disk = await openPersistence(store, { name: databaseName() })
    store.patch({ feature: { flag: true } })
    const text = disk.backup()
    store.reset()
    expect(store.state.feature.flag).toBe(false)
    disk.restore(text)
    expect(store.state.feature.flag).toBe(true)
    expect(JSON.parse(text)).toEqual({ schemaVersion: SCHEMA_VERSION, slices: { feature: { flag: true } } })
    expect(await disk.flush()).toBe(true)
    disk.close()
  })

  it('migrates an older JSON backup before restoring and saving it', async () => {
    const name = databaseName()
    const source = createCalculatorStore()
    const calculator = new Calculator(source, actions, () => undefined)
    for (const key of ['8', 'store', 'alpha', 'math', 'enter', '2', 'add', 'left']) calculator.press(key)
    const expected = source.snapshot()
    const { modes: _modes, ...legacySlices } = expected.slices
    const oldBackup = JSON.stringify({ schemaVersion: 0, ...legacySlices })
    expected.slices.modes = initialModes()

    const store = createCalculatorStore()
    const disk = await openPersistence(store, { name })
    disk.restore(oldBackup)
    expect(store.snapshot()).toEqual(expected)
    expect(JSON.parse(disk.backup())).toEqual(expected)
    expect(await disk.flush()).toBe(true)
    disk.close()

    const reopened = createCalculatorStore()
    const next = await openPersistence(reopened, { name })
    expect(reopened.snapshot()).toEqual(expected)
    next.close()
  })

  it('preserves current and saved state when a backup is corrupted', async () => {
    const name = databaseName()
    const store = createCalculatorStore()
    const disk = await openPersistence(store, { name })
    const calculator = new Calculator(store, actions, () => undefined)
    for (const key of ['5', 'store', 'alpha', 'math', 'enter', '9', 'add', 'left']) calculator.press(key)
    await disk.flush()
    const before = store.snapshot()
    const listener = vi.fn()
    store.subscribe(listener)
    const { memory: _savedMemory, ...incomplete } = before.slices
    const backups = [
      '{"schemaVersion":1,"slices":',
      JSON.stringify({ ...before, slices: incomplete }),
      JSON.stringify({ ...before, slices: { ...before.slices, memory: { ans: '5', variables: { A: 'NaN' } } } }),
    ]
    for (const backup of backups) {
      expect(() => disk.restore(backup)).toThrow()
      expect(store.snapshot()).toEqual(before)
    }
    expect(listener).not.toHaveBeenCalled()
    const raw = await openDB(name, 1)
    expect(await raw.get('data', 'snapshot')).toEqual(before)
    raw.close()
    disk.close()
  })

  it('writes after the 300 ms debounce and requests persistent storage once', async () => {
    const name = databaseName()
    const store = createCalculatorStore()
    const persist = vi.fn(async () => true)
    const storage = { persist } as unknown as StorageManager
    const disk = await openPersistence(store, { name, storage })
    store.patch({ memory: { ans: '10', variables: {} } })
    const check = await openDB(name, 1)
    expect(await check.get('data', 'snapshot')).toBeUndefined()
    await vi.waitFor(async () => {
      expect((await check.get('data', 'snapshot'))?.slices.memory.ans).toBe('10')
    }, { timeout: SAVE_DELAY * 4 })
    expect(persist).toHaveBeenCalledOnce()
    disk.close()
    const next = await openPersistence(store, { name, storage })
    await vi.waitFor(async () => expect(await check.get('data', 'persist-requested')).toBe(true))
    expect(persist).toHaveBeenCalledOnce()
    next.close()
    check.close()
  })

  it('loads and upgrades version 0 data in IndexedDB without loss', async () => {
    const name = databaseName()
    const store = createCalculatorStore()
    const calculator = new Calculator(store, actions, () => undefined)
    for (const key of ['7', 'store', 'alpha', 'math', 'enter', '3', 'multiply', '2', 'left']) calculator.press(key)
    const expected = store.snapshot()
    const { modes: _modes, ...legacySlices } = expected.slices
    const old = { schemaVersion: 0, ...legacySlices, formerFeature: { tokens: ['A', '5'] } }
    expected.slices.modes = initialModes()
    const raw = await openDB(name, 1, { upgrade: db => db.createObjectStore('data') })
    await raw.put('data', old, 'snapshot')

    const upgraded = createCalculatorStore()
    const disk = await openPersistence(upgraded, { name })
    expect(upgraded.state).toEqual({ ...store.state, modes: initialModes() })
    expect(await disk.flush()).toBe(true)
    expect(await raw.get('data', 'snapshot')).toEqual({
      ...expected, slices: { ...expected.slices, formerFeature: old.formerFeature },
    })
    disk.close()
    raw.close()
  })

  it('migrates M1 schema 1 to MathPrint without losing calculator data', async () => {
    const name = databaseName()
    const previous = {
      schemaVersion: 1,
      slices: {
        home: {
          input: ['1', '2', '+'], cursor: 2, insert: true, entries: [['5', '→', 'A']],
          transcript: [{ tokens: ['5', '→', 'A'], result: '5' }], recallIndex: null, selection: null,
        },
        memory: { ans: '5', variables: { A: '5' } },
        screen: { kind: 'home' },
      },
    }
    const raw = await openDB(name, 1, { upgrade: db => db.createObjectStore('data') })
    await raw.put('data', previous, 'snapshot')
    const store = createCalculatorStore()
    const disk = await openPersistence(store, { name })
    expect(store.snapshot()).toEqual({
      schemaVersion: SCHEMA_VERSION,
      slices: { ...previous.slices, graph: initialGraph(), stats: initialStats(), matrix: initialMatrices(), solver: initialSolver(),
        program: initialPrograms(), cas: { bindings: {} }, engineering: initialEngineering(), python: initialPython(),
        formula: initialFormula(), sessions: initialSessions(),
        home: { ...previous.slices.home, hiddenBefore: 0 }, modes: initialModes() },
    })
    store.patch({ modes: { ...store.state.modes, angle: 'DEGREE', entry: 'MATHPRINT', complex: 'a+bi' } })
    expect(await disk.flush()).toBe(true)
    const restored = createCalculatorStore()
    restored.restore(await raw.get('data', 'snapshot'))
    expect(restored.state).toEqual(store.state)
    disk.close()
    raw.close()
  })

  it('preserves a newer save when opening it with an older app', async () => {
    const name = databaseName()
    const raw = await openDB(name, 1, { upgrade: db => db.createObjectStore('data') })
    const newer = { schemaVersion: SCHEMA_VERSION + 1, slices: { future: { important: 10 } } }
    await raw.put('data', newer, 'snapshot')
    const store = createCalculatorStore()
    const disk = await openPersistence(store, { name })
    store.patch({ memory: { ans: '5', variables: {} } })
    expect(await disk.flush()).toBe(false)
    expect(await raw.get('data', 'snapshot')).toEqual(newer)
    expect(JSON.parse(disk.backup())).toEqual(newer)
    disk.close()
    raw.close()
  })
})
