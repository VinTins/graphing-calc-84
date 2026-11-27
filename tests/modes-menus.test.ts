import { describe, expect, it } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { clockDraft, storeClock } from '../src/clock'
import { menus, menuLabel } from '../src/menus'
import { modeRows } from '../src/modes'

function setup() {
  const store = createCalculatorStore()
  const calculator = new Calculator(store, { backup() {}, restore() {}, reset() {} }, () => undefined)
  return {
    store, press: (...ids: string[]) => ids.forEach(id => calculator.press(id)),
    answer: () => store.state.home.transcript.at(-1)?.shown,
  }
}

describe('MODE', () => {
  it('selects Degree using the real row order and applies it to the keypad', () => {
    const { press, store, answer } = setup()
    press('mode', 'down', 'down', 'right')
    expect(store.state.modes.angle).toBe('RADIAN')
    press('enter', 'second', 'mode', 'sin', '3', '0', 'enter')
    expect(store.state.modes.angle).toBe('DEGREE')
    expect(answer()).toBe('.5')
  })

  it('supports MODE choices that later screens will consume', () => {
    const { press, store } = setup()
    press('mode', 'down', 'down', 'down', 'right', 'right', 'enter', 'second', 'mode', 'variable')
    expect(store.state.modes.graph).toBe('POL')
    expect(store.state.home.input).toEqual(['θ'])
    expect(modeRows.map(row => row.key)).toContain('wizards')
  })

  it('edits and validates the calculator clock', () => {
    const { press, store } = setup()
    press('mode', ...Array<string>(modeRows.length - 1).fill('down'), 'enter')
    expect(store.state.screen.kind).toBe('clock')
    press(...Array<string>(7).fill('down'), 'right', 'down', 'enter')
    expect(store.state.modes.clock.shown).toBe(true)
    const invalid = clockDraft(store.state.modes.clock)
    invalid.values[2] = '18'
    expect(storeClock(invalid)).toBeUndefined()
  })
})

describe('MATH shortcuts and TEST/LOGIC', () => {
  it('exposes the menu tab order and selection keys', () => {
    expect(menus.math.map(tab => tab.title)).toEqual(['MATH', 'NUM', 'CMPLX', 'PROB', 'FRAC'])
    expect(menus.test.map(tab => tab.title)).toEqual(['TEST', 'LOGIC'])
    expect([menuLabel(0), menuLabel(9), menuLabel(10), menuLabel(12)]).toEqual(['1', '0', 'A', 'C'])
  })

  it('inserts fraction conversion, a comparison, and a logic command', () => {
    const { press, answer } = setup()
    press('decimal', '7', '5', 'math', '1', 'enter')
    expect(answer()).toBe('3/4')
    press('3', 'second', 'math', '3', '2', 'second', 'math', 'right', '1', '1', 'enter')
    expect(answer()).toBe('1')
  })

  it('uses STAT WIZARDS for PROB forms and can paste a command directly', () => {
    const { press, store, answer } = setup()
    press('math', 'right', 'right', 'right', '5')
    expect(store.state.screen).toMatchObject({ kind: 'wizard', name: 'randInt' })
    press('4', 'enter', '4', 'enter', '2', 'enter', 'enter', 'enter')
    expect(answer()).toBe('{4 4}')
    store.patch({ modes: { ...store.state.modes, wizards: 'OFF' } })
    press('math', 'right', 'right', 'right', '5')
    expect(store.state.screen.kind).toBe('home')
    expect(store.state.home.input).toEqual(['randInt('])
  })

  it('routes ALPHA shortcuts to their menus with device context', () => {
    const { press, store } = setup()
    for (const [key, group] of [['y-equations', 'frac'], ['window', 'func'], ['zoom', 'mtrx'], ['trace', 'yvar']]) {
      press('alpha', key)
      expect(store.state.screen).toMatchObject({ kind: 'menu', group })
      press('clear')
    }
    press('alpha', 'graph')
    expect(store.state.screen.kind).toBe('home')
  })
})
