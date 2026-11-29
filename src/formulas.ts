import type Decimal from 'decimal.js'
import { engineeringNumber } from './engineering-circuits'
import { D, pi } from './numbers'

const units = {
  scalar: [['', '1']], percent: [['%', '.01'], ['ratio', '1']],
  length: [['m', '1'], ['cm', '.01'], ['km', '1000'], ['ft', '.3048'], ['in', '.0254']],
  area: [['m²', '1'], ['cm²', '.0001'], ['ft²', '.09290304'], ['in²', '.00064516']],
  time: [['s', '1'], ['min', '60'], ['h', '3600']],
  speed: [['m/s', '1'], ['km/h', '1/3.6'], ['ft/s', '.3048']],
  acceleration: [['m/s²', '1'], ['ft/s²', '.3048']],
  mass: [['kg', '1'], ['g', '.001'], ['lb', '.45359237']],
  force: [['N', '1'], ['kN', '1000'], ['lbf', '4.4482216152605']],
  momentum: [['kg·m/s', '1'], ['N·s', '1']],
  energy: [['J', '1'], ['kJ', '1000'], ['Wh', '3600'], ['kWh', '3600000']],
  power: [['W', '1'], ['mW', '.001'], ['kW', '1000']],
  voltage: [['V', '1'], ['mV', '.001'], ['kV', '1000']],
  current: [['A', '1'], ['mA', '.001'], ['µA', '.000001']],
  resistance: [['Ω', '1'], ['kΩ', '1000'], ['MΩ', '1000000']],
  charge: [['C', '1'], ['mC', '.001'], ['µC', '.000001']],
} as const
type Dimension = keyof typeof units
interface Variable {
  symbol: string
  name: string
  dimension: Dimension
  nonnegative: boolean
}
type Solve = (unknown: number, values: Decimal[]) => Decimal
export interface Formula {
  id: string
  category: typeof formulaCategories[number]
  title: string
  equation: string
  variables: Variable[]
  solve: Solve
}

const variable = (symbol: string, name: string, dimension: Dimension = 'scalar', nonnegative = false): Variable =>
  ({ symbol, name, dimension, nonnegative })
const divide = (value: Decimal, divisor: Decimal) => {
  if (divisor.isZero()) throw new Error('These values do not give one finite solution.')
  return value.div(divisor)
}
const product = (scale = new D(1)): Solve => (index, [out, first, second]) =>
  index === 0 ? scale.times(first).times(second) :
    divide(out, scale.times(index === 1 ? second : first))
const squareProduct = (scale: Decimal): Solve => (index, [out, first, second]) => {
  if (index === 0) return scale.times(first).times(second.pow(2))
  if (index === 1) return divide(out, scale.times(second.pow(2)))
  return divide(out, scale.times(first)).sqrt()
}
const affine: Solve = (index, [out, offset, first, second]) => {
  if (index === 0) return offset.plus(first.times(second))
  if (index === 1) return out.minus(first.times(second))
  return divide(out.minus(offset), index === 2 ? second : first)
}
const mean: Solve = (index, [out, first, second]) =>
  index === 0 ? first.plus(second).div(2) : out.times(2).minus(index === 1 ? second : first)
const pythagorean: Solve = (index, [out, first, second]) =>
  index === 0 ? D.hypot(first, second) : out.pow(2).minus((index === 1 ? second : first).pow(2)).sqrt()

export const formulaCategories = ['Kinematics', 'Forces', 'Energy', 'Circuits', 'Geometry', 'Algebra'] as const
const [Kinematics, Forces, Energy, Circuits, Geometry, Algebra] = formulaCategories
const v = variable
export const formulas: readonly Formula[] = [
  { id: 'final-velocity', category: Kinematics, title: 'Final velocity', equation: 'v = v₀ + at',
    variables: [v('v', 'Final velocity', 'speed'), v('v₀', 'Initial velocity', 'speed'), v('a', 'Acceleration', 'acceleration'), v('t', 'Elapsed time', 'time', true)], solve: affine },
  { id: 'displacement', category: Kinematics, title: 'Constant-velocity displacement', equation: 'Δx = vt',
    variables: [v('Δx', 'Displacement', 'length'), v('v', 'Velocity', 'speed'), v('t', 'Elapsed time', 'time', true)], solve: product() },
  { id: 'newton', category: Forces, title: 'Newton’s second law', equation: 'F = ma',
    variables: [v('F', 'Net force', 'force'), v('m', 'Mass', 'mass', true), v('a', 'Acceleration', 'acceleration')], solve: product() },
  { id: 'weight', category: Forces, title: 'Weight', equation: 'W = mg',
    variables: [v('W', 'Weight', 'force', true), v('m', 'Mass', 'mass', true), v('g', 'Gravitational acceleration', 'acceleration', true)], solve: product() },
  { id: 'momentum', category: Forces, title: 'Linear momentum', equation: 'p = mv',
    variables: [v('p', 'Momentum', 'momentum'), v('m', 'Mass', 'mass', true), v('v', 'Velocity', 'speed')], solve: product() },
  { id: 'kinetic', category: Energy, title: 'Kinetic energy', equation: 'K = ½mv²',
    variables: [v('K', 'Kinetic energy', 'energy', true), v('m', 'Mass', 'mass', true), v('v', 'Speed', 'speed', true)], solve: squareProduct(new D('.5')) },
  { id: 'potential', category: Energy, title: 'Gravitational potential energy', equation: 'U = mgh',
    variables: [v('U', 'Potential energy', 'energy'), v('m', 'Mass', 'mass', true), v('g', 'Gravitational acceleration', 'acceleration', true), v('h', 'Height', 'length')],
    solve: (index, [out, m, g, h]) => index === 0 ? m.times(g).times(h) :
      divide(out, index === 1 ? g.times(h) : index === 2 ? m.times(h) : m.times(g)) },
  { id: 'work-power', category: Energy, title: 'Energy and power', equation: 'E = Pt',
    variables: [v('E', 'Energy', 'energy'), v('P', 'Power', 'power'), v('t', 'Elapsed time', 'time', true)], solve: product() },
  { id: 'ohm', category: Circuits, title: 'Ohm’s law', equation: 'V = IR',
    variables: [v('V', 'Voltage', 'voltage'), v('I', 'Current', 'current'), v('R', 'Resistance', 'resistance', true)], solve: product() },
  { id: 'electric-power', category: Circuits, title: 'Electrical power', equation: 'P = VI',
    variables: [v('P', 'Power', 'power'), v('V', 'Voltage', 'voltage'), v('I', 'Current', 'current')], solve: product() },
  { id: 'charge', category: Circuits, title: 'Charge and current', equation: 'Q = It',
    variables: [v('Q', 'Charge', 'charge'), v('I', 'Current', 'current'), v('t', 'Elapsed time', 'time', true)], solve: product() },
  { id: 'rectangle', category: Geometry, title: 'Area of a rectangle', equation: 'A = lw',
    variables: [v('A', 'Area', 'area', true), v('l', 'Length', 'length', true), v('w', 'Width', 'length', true)], solve: product() },
  { id: 'triangle', category: Geometry, title: 'Area of a triangle', equation: 'A = ½bh',
    variables: [v('A', 'Area', 'area', true), v('b', 'Base', 'length', true), v('h', 'Height', 'length', true)], solve: product(new D('.5')) },
  { id: 'circle', category: Geometry, title: 'Area of a circle', equation: 'A = πr²',
    variables: [v('A', 'Area', 'area', true), v('r', 'Radius', 'length', true)],
    solve: (index, [area, radius]) => index === 0 ? pi.times(radius.pow(2)) : area.div(pi).sqrt() },
  { id: 'pythagorean', category: Geometry, title: 'Pythagorean theorem', equation: 'c² = a² + b²',
    variables: [v('c', 'Hypotenuse', 'length', true), v('a', 'First leg', 'length', true), v('b', 'Second leg', 'length', true)], solve: pythagorean },
  { id: 'linear', category: Algebra, title: 'Linear equation', equation: 'y = mx + b',
    variables: [v('y', 'Output'), v('b', 'Intercept'), v('m', 'Slope'), v('x', 'Input')], solve: affine },
  { id: 'mean', category: Algebra, title: 'Mean of two numbers', equation: 'm = (a + b) ÷ 2',
    variables: [v('m', 'Mean'), v('a', 'First number'), v('b', 'Second number')], solve: mean },
  { id: 'percentage', category: Algebra, title: 'Percent of a number', equation: 'part = p × whole',
    variables: [v('part', 'Part'), v('p', 'Percent', 'percent'), v('whole', 'Whole')], solve: product() },
]

export const findFormula = (id: unknown) => formulas.find(formula => formula.id === id)
export const variableUnits = (variable: Variable): readonly (readonly [string, string])[] => units[variable.dimension]
export const formulaInputLimit = 60
export interface FormulaField { value: string; unit: string }

function scaleFor(variable: Variable, unit: string): Decimal {
  const scale = variableUnits(variable).find(([name]) => name === unit)?.[1]
  if (!scale) throw new Error('Choose a valid unit for ' + variable.name + '.')
  if (!scale.includes('/')) return new D(scale)
  const [numerator, denominator] = scale.split('/')
  return new D(numerator).div(denominator)
}

export function solveFormula(formula: Formula, fields: readonly FormulaField[]) {
  const blank = fields.map((field, index) => field.value.trim() ? -1 : index).filter(index => index >= 0)
  if (fields.length !== formula.variables.length || blank.length !== 1)
    throw new Error('Leave exactly one value blank to solve for it.')
  const [unknown] = blank
  const factors = formula.variables.map((variable, index) => scaleFor(variable, fields[index].unit))
  const values = formula.variables.map((variable, index) => {
    if (index === unknown) return new D(0)
    const value = engineeringNumber(fields[index].value, variable.name)
    if (variable.nonnegative && value.lt(0)) throw new Error(variable.name + ' must be zero or greater.')
    return value.times(factors[index])
  })
  const variable = formula.variables[unknown]
  const result = formula.solve(unknown, values).div(factors[unknown])
  if (!result.isFinite() || variable.nonnegative && result.lt(0))
    throw new Error('These values do not give a valid real solution.')
  return { variable, value: result, unit: fields[unknown].unit }
}
