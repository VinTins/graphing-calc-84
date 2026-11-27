import { describe, expect, it, vi } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'

function setup() {
  const store = createCalculatorStore()
  const notice = vi.fn()
  const calculator = new Calculator(store, { backup() {}, restore() {}, reset() {} }, () => undefined, notice)
  return { store, notice, press: (...ids: string[]) => ids.forEach(id => calculator.press(id)) }
}

describe('deferred keys and menus', () => {
  it.each([
    [['graph'], 3],
    [['stat'], 4],
    [['second', 'inverse'], 5],
    [['program'], 6],
    [['vars'], 7],
    [['second', 'trace'], 3],
    [['second', 'y-equations'], 4],
    [['second', '1'], 4],
    [['second', '7'], 3],
    [['second', 'multiply'], 5],
    [['second', '0'], 6],
    [['second', 'program'], 7],
    [['alpha', 'graph'], 3],
    [['alpha', 'enter'], 5],
    [['second', 'alpha', 'enter'], 5],
  ] as const)('shows the milestone for %j and keeps the current calculation', (keys, milestone) => {
    const { store, notice, press } = setup()
    press('1', 'add')
    const before = store.snapshot()
    press(...keys)
    expect(notice).toHaveBeenCalledExactlyOnceWith('NOT YET AVAILABLE – coming in M' + milestone)
    expect(store.snapshot()).toEqual(before)
  })

  it.each([
    [['math', 'alpha', 'program'], 'math', 5],
    [['alpha', 'trace', '1'], 'yvar', 3],
    [['alpha', 'zoom', '1'], 'mtrx', 5],
  ] as const)('shows the milestone for deferred menu items with %j', (keys, group, milestone) => {
    const { store, notice, press } = setup()
    press('3', ...keys)
    expect(notice).toHaveBeenCalledExactlyOnceWith('NOT YET AVAILABLE – coming in M' + milestone)
    expect(store.state.home.input).toEqual(['3'])
    expect(store.state.screen).toMatchObject({ kind: 'menu', group })
  })

  it('keeps supported math and modifier actions available', () => {
    const { store, notice, press } = setup()
    press('1', 'add', '2', 'enter', 'second', 'add', 'clear', 'alpha', 'math')
    expect(store.state.memory.ans).toBe('3')
    expect(store.state.home.input).toEqual(['A'])
    expect(notice).not.toHaveBeenCalled()
  })
})
