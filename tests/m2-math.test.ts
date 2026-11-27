import { describe, expect, it } from 'vitest'
import { evaluate, formatAnswer, type MathMemory } from '../src/math'
import { functionNames } from '../src/tokens'
import { initialModes, type Modes } from '../src/modes'

const mode = initialModes('CLASSIC')
const empty: MathMemory = { ans: '0', variables: {} }
const multi = [
  ...functionNames.map(name => name + '('), 'not(', 'Ans', 'nPr', 'nCr', 'and', 'xor', 'or', 'rand', 'rad',
  '►Frac', '►Dec', '►F◄D', 'n/d◄►Un/d', '►Rect', '►Polar', '►DMS', 'L1', 'L2', '⁻¹',
].sort((a, b) => b.length - a.length)

function tokens(expression: string): string[] {
  const result: string[] = []
  let rest = expression
  while (rest.length) {
    const token = multi.find(item => rest.startsWith(item)) ?? rest[0]
    rest = rest.slice(token.length)
    if (token !== ' ') result.push(token === '−' ? 'neg' : token)
  }
  return result
}

function run(expression: string, settings: Partial<Modes> = {}, memory = empty) {
  const modes = { ...mode, ...settings }
  const result = evaluate(tokens(expression), memory, modes)
  return { ...result, display: formatAnswer(result.value, modes, result.presentation) }
}

describe('trigonometry, logs, and angle entry', () => {
  it.each([
    ['sin(30)', 'DEGREE', '.5'], ['cos(60)', 'DEGREE', '.5'],
    ['sin(π÷6)', 'RADIAN', '.5'], ['sin(30°)', 'RADIAN', '.5'],
    ['sin(π rad÷2)', 'DEGREE', '1'], ['tan(45)', 'DEGREE', '1'],
    ['asin(.5)', 'DEGREE', '30'], ['acos(0)', 'DEGREE', '90'],
    ['atan(1)', 'RADIAN', '.7853981634'], ['cos(π)', 'RADIAN', '−1'],
    ['30°30′36"', 'DEGREE', '30.51'], ['30.5►DMS', 'DEGREE', '30°30′0″'],
    ['R►Pr(3,4)', 'RADIAN', '5'], ['R►Pθ(0,1)', 'DEGREE', '90'],
    ['P►Rx(2,60)', 'DEGREE', '1'], ['P►Ry(2,30)', 'DEGREE', '1'],
    ['log(100)', 'RADIAN', '2'], ['ln(e)', 'RADIAN', '1'],
    ['exp(0)', 'RADIAN', '1'], ['10^(3)', 'RADIAN', '1000'], ['logBASE(81,3)', 'RADIAN', '4'],
  ] as const)('%s in %s gives %s', (source, angle, result) => {
    expect(run(source, { angle }).display).toBe(result)
  })
})

describe('fraction, arithmetic, and numerical functions', () => {
  it.each([
    ['.75►Frac', '3/4'], ['.75►Dec', '.75'], ['−2.75n/d◄►Un/d', '−2 3/4'],
    ['abs(−2)', '2'], ['round(1.235,2)', '1.24'], ['iPart(−2.75)', '−2'],
    ['fPart(−2.75)', '−.75'], ['int(−2.75)', '−3'], ['min({3,1,2})', '1'],
    ['max(3,4)', '4'], ['lcm(6,9)', '18'], ['gcd(24,18)', '6'], ['remainder(10,3)', '1'],
    ['5!', '120'], ['10 nCr 3', '120'], ['10 nPr 3', '720'],
    ['2³', '8'], ['∛(−27)', '−3'],
    ['Σ(X²,X,1,4)', '30'], ['nDeriv(X²,X,3)', '6'], ['fnInt(X,X,0,2)', '2'],
    ['piecewise(0,X<0,7,X≥0)', '7'], ['piecewise(1÷0,0,3,1)', '3'],
  ])('%s displays %s', (source, expected) => {
    expect(run(source).display).toBe(expected)
  })

  it('evaluates an interval as a pair of comparisons inside a MathPrint piece', () => {
    const tokens = ['mp:piece2', '7', 'mp:next', '0', '<', 'X', '<', '5', 'mp:next', '8', 'mp:next', '1', 'mp:end']
    expect(evaluate(tokens, { ans: '0', variables: { X: '3' } }).value).toBe('7')
    expect(evaluate(tokens, { ans: '0', variables: { X: '9' } }).value).toBe('8')
  })

  it('finds the input at a numerical minimum and maximum', () => {
    expect(Number(run('fMin((X-2)²,X,0,5)').value)).toBeCloseTo(2, 4)
    expect(Number(run('fMax(−(X-3)²,X,0,5)').value)).toBeCloseTo(3, 4)
  })

  it('formats FIX, SCI, ENG, fractions, and decimal overrides', () => {
    expect(run('12345', { notation: 'SCI', digits: '2' }).display).toBe('1.23E4')
    expect(run('12345', { notation: 'ENG', digits: '2' }).display).toBe('12.35E3')
    expect(run('.0012', { notation: 'ENG' }).display).toBe('1.2E−3')
    expect(run('1÷3', { digits: '2' }).display).toBe('.33')
    const frac = run('.75►Frac')
    expect(run('Ans►F◄D', {}, { ...empty, ans: frac.value, ansPresentation: frac.presentation }).display).toBe('.75')
    expect(run('.75►Frac', { answer: 'DEC' }).display).toBe('3/4')
  })
})

describe('complex values and TEST/LOGIC', () => {
  it.each([
    ['(2+3i)(4-5i)', '23+2i'], ['(1+i)÷(1-i)', 'i'], ['i^4', '1'],
    ['√(−4)', '2i'], ['conj(2+3i)', '2−3i'], ['real(2+3i)', '2'],
    ['imag(2+3i)', '3'], ['angle(i)', '1.570796327'], ['abs(3+4i)', '5'],
    ['(1+i)=(1+i)', '1'], ['(1+i)≠(1-i)', '1'],
    ['2+3>4 and not(0)', '1'], ['1 or 0 and 0', '1'], ['1 xor 1', '0'],
    ['{1,2,3}+2', '{3 4 5}'], ['{1,2}≤{1,1}', '{1 0}'],
  ])('%s displays %s', (source, expected) => {
    expect(run(source, { complex: 'a+bi' }).display).toBe(expected)
  })

  it('uses radians for polar complex display even in Degree mode', () => {
    expect(run('i', { complex: 're^(θi)', angle: 'DEGREE' }).display).toBe('1e^(1.570796327i)')
    expect(run('i►Rect', { complex: 're^(θi)' }).display).toBe('i')
    expect(run('i►Polar').display).toBe('1e^(1.570796327i)')
    expect(run('i²', { complex: 'REAL' }).display).toBe('−1')
  })

  it.each([
    ['1+', 'SYNTAX'], ['1÷0', 'DIVIDE BY 0'], ['√(−4)', 'NONREAL ANS'], ['asin(2)', 'DOMAIN'],
    ['10^100', 'OVERFLOW'], ['sin(1,2)', 'ARGUMENT'], ['{1,2}+{3}', 'DIM MISMATCH'],
    ['{}', 'INVALID DIM'], ['L1', 'UNDEFINED'], ['i>0', 'DATA TYPE'], ['fMin(X²,X,2,1)', 'BOUND'],
  ])('names errors for %s', (source, expected) => {
    expect(() => run(source)).toThrow(expect.objectContaining({ code: expected }))
  })
})

describe('PROB', () => {
  it('keeps the random stream reproducible when rand is seeded', () => {
    const seeded = run('0→rand')
    const memory = { ...empty, seed: seeded.seed }
    expect(run('rand', {}, memory).value).toBe(run('rand', {}, memory).value)
    const first = run('rand', {}, memory)
    expect(run('rand', {}, { ...memory, seed: first.seed }).value).not.toBe(first.value)
  })

  it('returns bounded draws and distinct samples', () => {
    expect(run('randInt(4,4,3)').display).toBe('{4 4 4}')
    expect(run('randBin(5,1,2)').display).toBe('{5 5}')
    expect(run('randNorm(2,0)').display).toBe('2')
    const values = JSON.parse(run('randIntNoRep(1,5)').value)
    expect([...values].sort()).toEqual(['1', '2', '3', '4', '5'])
    expect(() => run('rand(0)')).toThrow(expect.objectContaining({ code: 'INVALID DIM' }))
  })
})
