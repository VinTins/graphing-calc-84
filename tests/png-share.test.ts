import { describe, expect, it, vi } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { canSharePng, sendPng } from '../src/png-share'
import { hasGraphImage, shareableCalculation } from '../src/share-images'

describe('PNG sharing', () => {
  const file = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'screen.png', { type: 'image/png' })

  it('passes the prepared PNG to native sharing when the browser accepts files', async () => {
    const browser = { canShare: vi.fn(() => true), share: vi.fn(async () => undefined) }
    const download = vi.fn()
    expect(await sendPng(browser, file, download)).toBe('shared')
    expect(browser.canShare).toHaveBeenCalledWith({ files: [file] })
    expect(browser.share).toHaveBeenCalledWith({ files: [file] })
    expect(download).not.toHaveBeenCalled()
  })

  it('downloads the same file when native file sharing is unavailable or fails', async () => {
    const download = vi.fn()
    expect(canSharePng({}, file)).toBe(false)
    expect(await sendPng({}, file, download)).toBe('downloaded')
    const failure = { canShare: () => true, share: async () => { throw new DOMException('Blocked', 'NotAllowedError') } }
    expect(await sendPng(failure, file, download)).toBe('downloaded')
    expect(download).toHaveBeenCalledTimes(2)
    expect(download).toHaveBeenLastCalledWith('screen.png', file)
  })

  it('keeps the PNG available when the user cancels the native picker', async () => {
    const download = vi.fn()
    const dismissed = { canShare: () => true, share: async () => { throw new DOMException('Dismissed', 'AbortError') } }
    expect(await sendPng(dismissed, file, download)).toBe('cancelled')
    expect(download).not.toHaveBeenCalled()
  })

  it('selects the highlighted calculation or latest result and detects active graphs', () => {
    const store = createCalculatorStore()
    const calculator = new Calculator(store, { backup() {}, restore() {}, reset() {} }, () => undefined)
    expect(shareableCalculation(store.state)).toBeUndefined()
    expect(hasGraphImage(store.state)).toBe(false)
    for (const id of ['2', 'enter', '9', 'enter']) calculator.press(id)
    expect(shareableCalculation(store.state)?.result).toBe('9')
    store.patch({ home: { ...store.state.home, selection: 1 } })
    expect(shareableCalculation(store.state)?.result).toBe('2')
    for (const id of ['y-equations', 'variable', 'square']) calculator.press(id)
    expect(hasGraphImage(store.state)).toBe(true)
  })

  it('captures Home before opening MEM and keeps MEM and calculator data intact on Share', () => {
    const store = createCalculatorStore()
    const capture = vi.fn(() => store.state.screen.kind)
    const share = vi.fn()
    const calculator = new Calculator(store, { backup() {}, restore() {}, reset() {}, rememberShareScreen: capture, share }, () => undefined)
    for (const id of ['2', 'enter', 'second', 'add']) calculator.press(id)
    expect(capture).toHaveReturnedWith('home')
    const memory = store.state.memory
    calculator.press('8')
    expect(share).toHaveBeenCalledOnce()
    expect(store.state.screen.kind).toBe('mem')
    expect(store.state.memory).toBe(memory)
  })
})
