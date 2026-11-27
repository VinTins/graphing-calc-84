import { describe, expect, it, vi } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'

function setup() {
  const store = createCalculatorStore()
  const memory = { backup: vi.fn(), restore: vi.fn(), reset: vi.fn() }
  const calculator = new Calculator(store, memory, () => undefined)
  const press = (...ids: string[]) => ids.forEach(id => calculator.press(id))
  return { store, memory, calculator, press }
}

describe('key state and home editor', () => {
  it('consumes one-shot modifiers and supports alpha lock', () => {
    const { calculator, store, press } = setup()
    press('second', 'power', 'alpha', 'math', '1', 'second', 'alpha', 'math', 'apps')
    expect(store.state.home.input).toEqual(['π', 'A', '1', 'A', 'B'])
    expect(calculator.modifier).toBe('lock')
    press('alpha', '1')
    expect(calculator.modifier).toBe('normal')
    expect(store.state.home.input.at(-1)).toBe('1')
  })

  it('overwrites, inserts, deletes and clears the current entry', () => {
    const { store, press } = setup()
    press('1', '2', '3', 'left', 'left', '4', 'left', 'second', 'delete', '5')
    expect(store.state.home).toMatchObject({ input: ['1', '5', '4', '3'], cursor: 2, insert: true })
    press('delete', 'left')
    expect(store.state.home).toMatchObject({ input: ['1', '5', '3'], cursor: 1, insert: false })
    press('clear')
    expect(store.state.home).toMatchObject({ input: [], cursor: 0 })
  })

  it('stores A through the keypad and keeps Ans at internal precision', () => {
    const { store, press } = setup()
    press('5', 'store', 'alpha', 'math', 'enter')
    press('alpha', 'math', 'add', '1', 'enter')
    expect(store.state.memory).toEqual({ variables: { A: '5' }, ans: '6' })
    press('1', 'divide', '3', 'enter', 'second', 'negate', 'multiply', '3', 'enter')
    expect(store.state.memory.ans).toBe('0.99999999999999')
    press('add', '1')
    expect(store.state.home.input).toEqual(['Ans', '+', '1'])
  })

  it('cycles ENTRY, pastes selected results, and retains ENTRY after clearing the visible calculations', () => {
    const { store, press } = setup()
    press('1', 'add', '2', 'enter', '9', 'enter')
    press('second', 'enter')
    expect(store.state.home.input).toEqual(['9'])
    press('second', 'enter')
    expect(store.state.home.input).toEqual(['1', '+', '2'])
    press('second', 'enter')
    expect(store.state.home.input).toEqual(['9'])
    press('clear', 'up', 'enter')
    expect(store.state.home.input).toEqual(['9'])
    press('clear', 'clear', 'second', 'enter')
    expect(store.state.home.transcript).toHaveLength(2)
    expect(store.state.home.hiddenBefore).toBe(2)
    expect(store.state.home.input).toEqual(['9'])
  })

  it('keeps the most recent 50 submissions', () => {
    const { store, press } = setup()
    for (let index = 0; index < 52; index++) press(...String(index).split(''), 'enter')
    expect(store.state.home.entries).toHaveLength(50)
    expect(store.state.home.entries.at(0)).toEqual(['2'])
    expect(store.state.home.entries.at(-1)).toEqual(['5', '1'])
  })

  it('opens the syntax error screen and can return to the error location', () => {
    const { store, press } = setup()
    press('1', 'add', 'left', 'enter')
    expect(store.state.screen).toEqual({ kind: 'error', code: 'SYNTAX', at: 2, selected: 0 })
    press('down', 'enter')
    expect(store.state.screen.kind).toBe('home')
    expect(store.state.home).toMatchObject({ input: ['1', '+'], cursor: 2 })
    press('2', 'enter')
    expect(store.state.memory.ans).toBe('3')
    press('1', 'add', 'enter', '1')
    expect(store.state.home.input).toEqual([])
  })

  it('clears modifiers through OFF and resumes the prior entry', () => {
    const { store, calculator, press } = setup()
    press('1', '2', 'left', 'second', 'on')
    expect(store.state.screen.kind).toBe('off')
    press('9', 'on')
    expect(calculator.modifier).toBe('normal')
    expect(store.state.home).toMatchObject({ input: ['1', '2'], cursor: 1 })
  })
})

describe('MEM', () => {
  it('dispatches backup and restore from separate items', () => {
    const { memory, press } = setup()
    press('second', 'add', '2', '3')
    expect(memory.backup).toHaveBeenCalledOnce()
    expect(memory.restore).toHaveBeenCalledOnce()
    expect(memory.reset).not.toHaveBeenCalled()
  })

  it('requires confirmation before resetting editor, history, and variables', () => {
    const { store, memory, press } = setup()
    press('5', 'store', 'alpha', 'math', 'enter', 'second', 'add', '1', 'enter')
    expect(store.state.memory.variables.A).toBe('5')
    expect(store.state.screen.kind).toBe('mem')
    press('1', '2')
    expect(store.snapshot()).toEqual(createCalculatorStore().snapshot())
    expect(memory.reset).toHaveBeenCalledOnce()
  })
})
