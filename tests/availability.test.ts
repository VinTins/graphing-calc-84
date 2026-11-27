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
    ['second','store'],
    ['second','variable'],
  ] as const)('shows a status for unavailable keys and keeps the current calculation', (...keys) => {
    const { store, notice, press } = setup()
    press('1', 'add')
    const before = store.snapshot()
    press(...keys)
    expect(notice).toHaveBeenCalledExactlyOnceWith('This command is unavailable in the web app.')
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
