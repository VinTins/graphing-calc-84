import { describe, expect, it } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { initialModes } from '../src/modes'
import { END, validStructures } from '../src/templates'
import { tokenizeTypedInput } from '../src/typed-input'

const makeCalculator = () => new Calculator(createCalculatorStore(), { backup() {}, restore() {}, reset() {} }, () => {})
const parse = (source: string, options = initialModes()) => tokenizeTypedInput(source, source.length, undefined, options)
const press = (calculator: Calculator, ...ids: string[]) => ids.forEach(id => calculator.press(id))

describe('phone keyboard tokens', () => {
  it.each(['MATHPRINT', 'CLASSIC'] as const)('matches keypad entry for x^2-5x+6 in %s', entry => {
    const keypad = makeCalculator()
    const typed = makeCalculator()
    for (const calculator of [keypad, typed]) {
      calculator.store.patch({ modes: { ...calculator.store.state.modes, entry, entryExplicit: true } })
      press(calculator, '3', 'store', 'variable', 'enter')
    }
    press(keypad, 'variable', 'power', '2', ...(entry === 'MATHPRINT' ? ['right'] : []),
      'subtract', '5', 'variable', 'add', '6')
    typed.replaceTypedInput(0, 0, 'x^2-5x+6', 8)
    expect(typed.store.state.home.input).toEqual(keypad.store.state.home.input)
    expect(typed.store.state.home.cursor).toBe(keypad.store.state.home.cursor)
    press(typed, 'enter')
    press(keypad, 'enter')
    expect(typed.store.state.memory.ans).toBe('0')
    expect(typed.store.state.home.transcript).toEqual(keypad.store.state.home.transcript)
  })

  it('uses keypad function, root, constant, operator, and sign tokens', () => {
    expect(parse('2pi').tokens).toEqual(['2', 'π'])
    expect(parse('ans/e + sin(cos(0)) - ln(e) * log(100)').tokens).toEqual([
      'Ans', '÷', 'e', '+', 'sin(', 'cos(', '0', ')', ')', '-', 'ln(', 'e', ')', '×', 'log(', '1', '0', '0', ')',
    ])
    expect(parse('-2 * -.5 - 1e-3').tokens).toEqual(['neg', '2', '×', 'neg', '.', '5', '-', '1', 'EE', 'neg', '3'])
    expect(parse('1e+3').tokens).toEqual(['1', 'EE', '3'])
    expect(parse('sqrt(16)').tokens).toEqual(['mp:sqrt', '1', '6', END])
    expect(parse('sqrt(16)', initialModes('CLASSIC')).tokens).toEqual(['√(', '1', '6', ')'])
    const calculator = makeCalculator()
    calculator.replaceTypedInput(0, 0, 'sqrt(16)', 8)
    press(calculator, 'enter')
    expect(calculator.store.state.memory.ans).toBe('4')
  })

  it('keeps pending templates valid and preserves Classic left-to-right versus MathPrint nested powers', () => {
    expect(parse('sqrt(')).toEqual({ tokens: ['mp:sqrt', END], cursor: 1 })
    expect(parse('2^')).toEqual({ tokens: ['2', 'mp:pow', END], cursor: 2 })
    expect(parse('2^(3+')).toMatchObject({ cursor: 5 })
    expect(validStructures(parse('sqrt(2^sqrt(3').tokens)).toBe(true)
    expect(parse('2^3^2').tokens).toEqual(['2', 'mp:pow', '3', 'mp:pow', '2', END, END])
    expect(parse('2^3^2', initialModes('CLASSIC')).tokens).toEqual(['2', '^', '3', '^', '2'])
    expect(parse('x^-12+3').tokens).toEqual(['X', 'mp:pow', 'neg', '1', '2', END, '+', '3'])
  })

  it('keeps an unrecognized token through Backup and sends Goto to its position before either engine runs', () => {
    const calculator = makeCalculator()
    const restored = makeCalculator()
    calculator.replaceTypedInput(0, 0, '1+wrong+2', 9)
    restored.store.restore(calculator.store.snapshot())
    restored.store.patch({ modes: { ...restored.store.state.modes, cas: 'ON' } })
    press(restored, 'enter')
    expect(restored.store.state.screen).toMatchObject({ kind: 'error', code: 'SYNTAX', at: 2 })
    const reopened = makeCalculator()
    reopened.store.restore(restored.store.snapshot())
    press(reopened, '2')
    expect(reopened.store.state.home.cursor).toBe(2)
    press(reopened, 'delete', '3')
    expect(reopened.store.state.home.input).toEqual(['1', '+', '3', '2'])
  })

  it('inserts at the calculator cursor and keeps existing structured keypad tokens', () => {
    const calculator = makeCalculator()
    press(calculator, 'second', 'square', '1', '6', 'right', 'add', '4', 'left')
    calculator.replaceTypedInput(calculator.store.state.home.cursor, 0, '2*', 2)
    press(calculator, 'enter')
    expect(calculator.store.state.memory.ans).toBe('12')
  })
})
