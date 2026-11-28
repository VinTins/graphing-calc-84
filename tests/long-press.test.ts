import { describe, expect, it } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { SCHEMA_VERSION } from '../src/migrations'
import { modeRows } from '../src/modes'
import { END } from '../src/templates'

describe('long-press for 2nd', () => {
  it('uses the second function once, even when 2nd was already active', () => {
    const store = createCalculatorStore()
    const calculator = new Calculator(store, { backup() {}, restore() {}, reset() {} }, () => {})
    calculator.press('second')
    calculator.press('square', true)
    expect(store.state.home.input).toEqual(['mp:sqrt', END])
    expect(store.state.home.cursor).toBe(1)
    expect(calculator.modifier).toBe('normal')
    calculator.press('alpha', true)
    expect(calculator.modifier).toBe('lock')
  })

  it.each([19, 20])('migrates schema 14 with the active MODE row %i and preserves the prior state', row => {
    const store = createCalculatorStore()
    const { longPressSecond: _newChoice, ...modes } = store.state.modes
    const prior = {
      ...store.snapshot().slices, modes: { ...modes, screenTheme: 'CLASSIC LCD' },
      screen: { kind: 'mode', row, column: 0 }, home: { ...store.state.home, input: ['X'], cursor: 1 },
    }
    store.restore({ schemaVersion: 14, slices: prior })
    expect(store.snapshot()).toEqual({
      schemaVersion: SCHEMA_VERSION,
      slices: { ...prior, modes: { ...prior.modes, longPressSecond: 'ON' },
        screen: { kind: 'mode', row: row + 1, column: 0 } },
    })
  })

  it('saves the MODE setting and uses ON again after RAM reset', () => {
    const store = createCalculatorStore()
    const calculator = new Calculator(store, { backup() {}, restore() {}, reset() {} }, () => {})
    const row = modeRows.findIndex(group => group.key === 'longPressSecond')
    store.patch({ screen: { kind: 'mode', row, column: 0 } })
    calculator.press('right')
    calculator.press('enter')
    const backup = store.snapshot()
    expect(store.state.modes.longPressSecond).toBe('OFF')
    store.reset()
    expect(store.state.modes.longPressSecond).toBe('ON')
    store.restore(backup)
    expect(store.state.modes.longPressSecond).toBe('OFF')
  })
})
