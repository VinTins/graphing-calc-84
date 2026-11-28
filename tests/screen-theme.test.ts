import { describe, expect, it } from 'vitest'
import { createCalculatorStore } from '../src/calculator-state'
import { SCHEMA_VERSION } from '../src/migrations'
import { modeRows } from '../src/modes'
import { classicScreen, contrastRatio, lightGraphBackground, lightGraphCurves, modernScreen } from '../src/screen-theme'

describe('screen themes', () => {
  it('gives old saves the Modern theme and preserves the active MODE row and other slices', () => {
    const store = createCalculatorStore()
    store.patch({
      modes: { ...store.state.modes, angle: 'DEGREE', entry: 'CLASSIC', entryExplicit: true },
      home: { ...store.state.home, input: ['2', '+'], cursor: 1 },
      memory: { ans: '2', variables: { A: '2' } },
      screen: { kind: 'mode', row: 18, column: 0 },
    })
    const backup = store.snapshot()
    const { screenTheme: _theme, ...oldModes } = store.state.modes
    const restored = createCalculatorStore()
    restored.restore({ schemaVersion: 13, slices: { ...backup.slices, modes: oldModes } })
    expect(restored.snapshot()).toEqual({
      schemaVersion: SCHEMA_VERSION,
      slices: { ...backup.slices, screen: { kind: 'mode', row: modeRows.length, column: 0 } },
    })
  })

  it('round-trips Classic LCD, rejects an invalid theme without changing state, and resets to Modern', () => {
    const store = createCalculatorStore()
    store.patch({ modes: { ...store.state.modes, screenTheme: 'CLASSIC LCD' } })
    const backup = JSON.parse(JSON.stringify(store.snapshot()))
    const restored = createCalculatorStore()
    restored.restore(backup)
    expect(restored.state.modes.screenTheme).toBe('CLASSIC LCD')
    const invalid = { ...backup, slices: { ...backup.slices, modes: { ...backup.slices.modes, screenTheme: 'GREEN' } } }
    expect(() => restored.restore(invalid)).toThrow()
    expect(restored.snapshot()).toEqual(backup)
    restored.reset()
    expect(restored.state.modes.screenTheme).toBe('MODERN')
  })

  it('represents the text palette and graph curves with AA contrast against their backgrounds', () => {
    for (const [palette, selection] of [[modernScreen, '#1C3040'], [classicScreen, '#A9B89C']] as const) {
      for (const ink of [palette.text, palette.input, palette.muted, palette.result, palette.accent, palette.error]) {
        expect(contrastRatio(ink, palette.background)).toBeGreaterThanOrEqual(4.5)
      }
      for (const ink of [palette.text, palette.input, palette.result, palette.accent]) {
        expect(contrastRatio(ink, selection)).toBeGreaterThanOrEqual(4.5)
      }
      for (const curve of palette.curves) expect(contrastRatio(curve, palette.background)).toBeGreaterThanOrEqual(4.5)
    }
    for (const curve of lightGraphCurves) expect(contrastRatio(curve, lightGraphBackground)).toBeGreaterThanOrEqual(4.5)
  })
})
