import { describe, expect, it } from 'vitest'
import { arrows, keyRows, keys } from '../src/keys'
import { keyAccessibleName,REPEAT_DELAY,REPEAT_INTERVAL } from '../src/keypad'

describe('keypad map', () => {
  it('keeps all ten rows and the separate four-direction pad in order', () => {
    expect(keyRows.map(row => row.map(key => key.label))).toEqual([
      ['Y=', 'WINDOW', 'ZOOM', 'TRACE', 'GRAPH'],
      ['2nd', 'MODE', 'DEL'],
      ['ALPHA', 'X,T,θ,n', 'STAT'],
      ['MATH', 'APPS', 'PRGM', 'VARS', 'CLEAR'],
      ['x⁻¹', 'SIN', 'COS', 'TAN', '^'],
      ['x²', ',', '(', ')', '÷'],
      ['LOG', '7', '8', '9', '×'],
      ['LN', '4', '5', '6', '−'],
      ['STO→', '1', '2', '3', '+'],
      ['ON', '0', '.', '(−)', 'ENTER'],
    ])
    expect(arrows.map(key => key.id)).toEqual(['up', 'left', 'right', 'down'])
    expect(keys.size).toBe(50)
  })

  it('keeps the shortcut, memory, insert, and solver legends on the specified keys', () => {
    expect(keyRows[0].map(key => key.alpha)).toEqual(['F1', 'F2', 'F3', 'F4', 'F5'])
    expect(keys.get('add')?.second).toBe('MEM')
    expect(keys.get('delete')?.second).toBe('INS')
    expect(keys.get('enter')).toMatchObject({ second: 'ENTRY', alpha: 'SOLVE' })
  })

  it('uses the device repeat delay and interval', () => {
    expect([REPEAT_DELAY, REPEAT_INTERVAL]).toEqual([400, 80])
  })

  it('gives all 50 keys unique spoken names and separates subtraction from negation',()=>{
    const labels=[...keys.values()].map(keyAccessibleName)
    expect(new Set(labels).size).toBe(50)
    expect(keyAccessibleName(keys.get('subtract')!)).toMatch(/^Subtract/)
    expect(keyAccessibleName(keys.get('negate')!)).toMatch(/^Negative sign/)
    expect(keyAccessibleName(keys.get('add')!)).toBe('Plus, Second Memory, Alpha Quotation mark')
  })
})
