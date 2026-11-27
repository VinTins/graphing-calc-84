import { describe, expect, it, vi } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'

function setup() {
  const store = createCalculatorStore()
  const notice = vi.fn()
  const calculator = new Calculator(store, { backup() {}, restore() {}, reset() {} }, () => undefined, notice)
  return { store, notice, press: (...ids: string[]) => ids.forEach(id => calculator.press(id)) }
}

describe('deferred keys', () => {
  it.each([
    [['program'], 6],
    [['vars'], 7],
    [['second', 'store'], 7],
    [['second', '0'], 6],
    [['second', 'program'], 7],
  ] as const)('shows the milestone for %j and keeps the current calculation', (keys, milestone) => {
    const { store, notice, press } = setup()
    press('1', 'add')
    const before = store.snapshot()
    press(...keys)
    expect(notice).toHaveBeenCalledExactlyOnceWith('NOT YET AVAILABLE – coming in M' + milestone)
    expect(store.snapshot()).toEqual(before)
  })

  it('keeps supported math and modifier actions available', () => {
    const { store, notice, press } = setup()
    press('1', 'add', '2', 'enter', 'second', 'add', 'clear', 'alpha', 'math')
    expect(store.state.memory.ans).toBe('3')
    expect(store.state.home.input).toEqual(['A'])
    expect(notice).not.toHaveBeenCalled()
  })
})
