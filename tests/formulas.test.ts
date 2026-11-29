import { describe, expect, it } from 'vitest'
import { findFormula, formulaCategories, formulas, solveFormula, variableUnits } from '../src/formulas'
import { resetFormula } from '../src/m16-state'

const examples: Record<string, string[]> = {
  'final-velocity': ['19.6', '0', '9.8', '2'],
  displacement: ['10', '2', '5'],
  newton: ['10', '2', '5'],
  weight: ['19.6', '2', '9.8'],
  momentum: ['15', '3', '5'],
  kinetic: ['24', '3', '4'],
  potential: ['58.8', '3', '9.8', '2'],
  'work-power': ['80', '20', '4'],
  ohm: ['12', '3', '4'],
  'electric-power': ['36', '12', '3'],
  charge: ['12', '3', '4'],
  rectangle: ['12', '3', '4'],
  triangle: ['6', '3', '4'],
  circle: ['28.274333882308', '3'],
  pythagorean: ['5', '3', '4'],
  linear: ['13', '5', '2', '4'],
  mean: ['6', '4', '8'],
  percentage: ['25', '12.5', '200'],
}

describe('formula library', () => {
  it('has working formulas in all six categories', () => {
    expect([...new Set(formulas.map(formula => formula.category))]).toEqual(formulaCategories)
    expect(Object.keys(examples)).toEqual(formulas.map(formula => formula.id))
  })

  it.each(formulas)('can solve for every missing variable in $title', formula => {
    const values = examples[formula.id]
    expect(values.length).toBe(formula.variables.length)
    for (const [unknown, variable] of formula.variables.entries()) {
      const fields = resetFormula(formula).fields.map((field, index) => ({ ...field, value: index === unknown ? '' : values[index] }))
      const result = solveFormula(formula, fields)
      expect(result.variable.symbol).toBe(variable.symbol)
      expect(result.value.toNumber()).toBeCloseTo(Number(values[unknown]), 11)
      expect(result.unit).toBe(variableUnits(variable)[0][0])
    }
  })

  it('converts known and requested units with decimal arithmetic', () => {
    const formula = findFormula('final-velocity')!
    const result = solveFormula(formula, [
      { value: '', unit: 'km/h' }, { value: '36', unit: 'km/h' },
      { value: '2', unit: 'm/s²' }, { value: '.5', unit: 'min' },
    ])
    expect(result.value.toString()).toBe('252')
    expect(result.unit).toBe('km/h')
    const ohm = findFormula('ohm')!
    expect(solveFormula(ohm, [
      { value: '', unit: 'V' }, { value: '3', unit: 'mA' }, { value: '4', unit: 'kΩ' },
    ]).value.toString()).toBe('12')
  })

  it('rejects ambiguous, invalid and dimensionally incompatible entries', () => {
    const ohm = findFormula('ohm')!
    const [voltage, current, resistance] = resetFormula(ohm).fields
    expect(() => solveFormula(ohm, [voltage, current, resistance])).toThrow('exactly one')
    expect(() => solveFormula(ohm, [{ ...voltage, value: '1' }, { ...current, value: '0' }, resistance])).toThrow('one finite')
    expect(() => solveFormula(ohm, [voltage, { ...current, value: '2' }, { ...resistance, value: '-4' }])).toThrow('zero or greater')
    expect(() => solveFormula(ohm, [voltage, { value: '2', unit: 's' }, { ...resistance, value: '4' }])).toThrow('valid unit')
    const triangle = findFormula('pythagorean')!
    expect(() => solveFormula(triangle, [
      { value: '3', unit: 'm' }, { value: '5', unit: 'm' }, { value: '', unit: 'm' },
    ])).toThrow('valid real')
  })
})
