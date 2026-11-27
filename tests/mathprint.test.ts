import { describe, expect, it } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { expressionRows } from '../src/mathprint-layout'
import { END, FIELD, validStructures } from '../src/templates'

const measure = (text: string, size: number) => text.length * size * .6

function setup() {
  const store = createCalculatorStore()
  const calculator = new Calculator(store, { backup() {}, restore() {}, reset() {} }, () => undefined)
  return {
    store,
    press: (...ids: string[]) => ids.forEach(id => calculator.press(id)),
    shown: () => store.state.home.transcript.at(-1)?.shown,
  }
}

describe('the three agreed exponent paths', () => {
  it('evaluates 2^3^2 left to right in Classic mode', () => {
    const { press, store, shown } = setup()
    press('mode', 'up', 'right', 'enter', 'second', 'mode')
    expect(store.state.modes.entry).toBe('CLASSIC')
    press('2', 'power', '3', 'power', '2')
    expect(store.state.home.input).toEqual(['2', '^', '3', '^', '2'])
    press('enter')
    expect(shown()).toBe('64')
  })

  it('nests the second power in MathPrint when typed straight through', () => {
    const { press, store, shown } = setup()
    press('2', 'power', '3', 'power', '2')
    expect(store.state.home.input).toEqual(['2', 'mp:pow', '3', 'mp:pow', '2', END, END])
    expect(expressionRows(store.state.home.input, store.state.home.cursor, measure, 290, true)[0].caret?.y).toBeLessThan(-10)
    press('enter')
    expect(shown()).toBe('512')
  })

  it('uses a second top-level power after right-arrow exits the first one', () => {
    const { press, store, shown } = setup()
    press('2', 'power', '3', 'right', 'power', '2')
    expect(store.state.home.input).toEqual(['2', 'mp:pow', '3', END, 'mp:pow', '2', END])
    press('enter')
    expect(shown()).toBe('64')
  })
})

describe('structured input and navigation', () => {
  it('edits the numerator and denominator independently and displays a fraction', () => {
    const { press, store, shown } = setup()
    press('alpha', 'y-equations', '1', '1')
    expect(expressionRows(store.state.home.input, store.state.home.cursor, measure, 290, true)[0].caret?.y).toBeLessThan(0)
    press('down', '3')
    expect(expressionRows(store.state.home.input, store.state.home.cursor, measure, 290, true)[0].caret?.y).toBeGreaterThan(0)
    press('right', 'add', 'alpha', 'y-equations', '1', '1', 'down', '3', 'enter')
    expect(shown()).toBe('2/3')
  })

  it('preserves complete templates on overwrite, deletion, and recall', () => {
    const { press, store, shown } = setup()
    press('second', 'square', '1', '6', 'enter')
    expect(shown()).toBe('4')
    press('second', 'enter', 'left', 'delete')
    expect(validStructures(store.state.home.input)).toBe(true)
    expect(store.state.home.input).toEqual([])
    expect(validStructures(['mp:frac', FIELD, FIELD, END])).toBe(false)
  })

  it('keeps token-accurate Goto inside an empty exponent', () => {
    const { press, store, shown } = setup()
    press('2', 'power', 'enter')
    expect(store.state.screen).toMatchObject({ kind: 'error', code: 'SYNTAX', at: 2 })
    press('2', '3', 'enter')
    expect(shown()).toBe('8')
  })
})
