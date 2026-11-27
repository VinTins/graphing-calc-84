import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { describe, expect, it } from 'vitest'
import { Calculator } from '../src/calculator'
import { CALCULATION_LIMIT, createCalculatorStore } from '../src/calculator-state'
import { SCHEMA_VERSION } from '../src/migrations'
import { openPersistence } from '../src/persistence'
import { modeRows } from '../src/modes'

const actions = { backup() {}, restore() {}, reset() {} }

function setup() {
  const store = createCalculatorStore()
  const calculator = new Calculator(store, actions, () => undefined)
  return { store, press: (...ids: string[]) => ids.forEach(id => calculator.press(id)) }
}

describe('Keep history after CLEAR', () => {
  it('hides the home transcript and pastes a selected input or answer', () => {
    const { store, press } = setup()
    expect(store.state.modes.keepHistory).toBe('ON')
    press('2', 'add', '3', 'enter', 'clear')
    expect(store.state.home.hiddenBefore).toBe(1)
    expect(store.state.home.transcript).toHaveLength(1)
    press('up', 'enter')
    expect(store.state.home.input).toEqual(['5'])
    press('clear', 'up', 'up', 'enter')
    expect(store.state.home.input).toEqual(['2', '+', '3'])
    press('clear', '8', 'enter')
    expect(store.state.home.transcript.slice(store.state.home.hiddenBefore).map(line => line.result)).toEqual(['8'])
  })

  it('uses native history actions when turned off in MODE', () => {
    const { store, press } = setup()
    press('mode', ...Array<string>(12).fill('down'), 'right', 'enter', 'clear')
    expect(store.state.modes.keepHistory).toBe('OFF')
    press('7', 'enter', 'clear', 'up', 'enter')
    expect(store.state.home.input).toEqual(['7'])
    press('clear', 'up', 'clear')
    expect(store.state.home.transcript).toHaveLength(0)
  })

  it('pastes list answers in the app setting and follows native restrictions when off', () => {
    const { store, press } = setup()
    press('second', 'open', '2', 'comma', '3', 'second', 'close', 'enter', 'clear', 'up', 'enter')
    expect(store.state.home.input).toEqual(['{', '2', ',', '3', '}'])
    press('clear')
    store.patch({ modes: { ...store.state.modes, keepHistory: 'OFF' } })
    press('up', 'enter')
    expect(store.state.home.input).toEqual([])
    press('up', 'enter')
    expect(store.state.home.input).toEqual(['{', '2', ',', '3', '}'])
  })

  it('keeps the latest 100 calculations through restart and backup and clears them on RAM reset', async () => {
    const name = crypto.randomUUID()
    const { store, press } = setup()
    const disk = await openPersistence(store, { name })
    for (let n = 1; n <= 105; n++) press(...String(n), 'enter')
    press('clear', 'up')
    expect(store.state.home.transcript.map(line => line.result)).toHaveLength(CALCULATION_LIMIT)
    expect(store.state.home.transcript[0].result).toBe('6')
    expect(store.state.home.entries).toHaveLength(50)
    expect(store.state.home.hiddenBefore).toBe(100)
    expect(await disk.flush()).toBe(true)
    const backup = disk.backup()
    disk.close()

    const reopened = setup()
    const again = await openPersistence(reopened.store, { name })
    expect(reopened.store.snapshot()).toEqual(store.snapshot())
    reopened.press('second', 'add', '1', '2')
    expect(reopened.store.state.home.transcript).toEqual([])
    expect(reopened.store.state.home.entries).toEqual([])
    again.restore(backup)
    expect(reopened.store.state.home.transcript).toHaveLength(100)
    expect(reopened.store.state.home.selection).toBe(199)
    expect(reopened.store.state.home.hiddenBefore).toBe(100)
    again.close()
  })

  it('migrates schema 3 history and leaves the cursor on the clock row', async () => {
    const name = crypto.randomUUID()
    const { store, press } = setup()
    press('8', 'enter')
    const { keepHistory: _mode, ...modes } = store.state.modes
    const { hiddenBefore: _hidden, ...home } = store.state.home
    const old = { schemaVersion: 3, slices: { modes, home, memory: store.state.memory, screen: {kind:'mode', row:13, column:0} } }
    const raw = await openDB(name, 1, { upgrade: db => db.createObjectStore('data') })
    await raw.put('data', old, 'snapshot')
    const restored = createCalculatorStore()
    const disk = await openPersistence(restored, { name })
    expect(restored.state.modes.keepHistory).toBe('ON')
    expect(restored.state.home.transcript).toEqual(home.transcript)
    expect(restored.state.home.hiddenBefore).toBe(0)
    expect(restored.state.screen).toEqual({kind:'mode', row:modeRows.length, column:0})
    expect(await disk.flush()).toBe(true)
    expect((await raw.get('data', 'snapshot')).schemaVersion).toBe(SCHEMA_VERSION)
    disk.close()
    raw.close()
  })
})
