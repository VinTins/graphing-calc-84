import { describe, expect, it } from 'vitest'
import { evaluate, formatAnswer } from '../src/math'

function tokens(expression: string): string[] {
  return (expression.match(/√\(|Ans|⁻¹|EE|./gu) ?? []).map(token => token === '−' ? 'neg' : token)
}

const run = (expression: string) => evaluate(tokens(expression)).value

describe('Classic expressions', () => {
  it.each([
    ['2(3+4)', '14'],
    ['−2²', '−4'],
    ['1÷3×3', '1'],
    ['2^3^2', '64'],
    ['6÷2(1+2)', '9'],
    ['√(16)', '4'],
    ['1÷3', '.3333333333'],
    ['10^10', '1E10'],
    ['2(3+4', '14'],
    ['−(2+3)²', '−25'],
    ['(−2)²', '4'],
    ['4⁻¹', '.25'],
    ['2^−2', '.25'],
    ['2^3²', '512'],
    ['2EE−3', '.002'],
    ['2EE−4', '2E−4'],
    ['1EE99', '1E99'],
    ['9999999999.5', '1E10'],
  ])('shows %s as %s', (expression, expected) => {
    expect(formatAnswer(run(expression))).toBe(expected)
  })

  it('keeps 14 significant digits inside the engine', () => {
    expect(run('1÷3')).toBe('0.33333333333333')
    expect(run('1÷3×3')).toBe('0.99999999999999')
    expect(run('1.23456789012345')).toBe('1.2345678901235')
  })

  it('reads Ans, variables, theta, and store targets', () => {
    expect(evaluate(tokens('5→A'))).toEqual({ value: '5', target: 'A' })
    const memory = { ans: '7', variables: { A: '5', θ: '2' } }
    expect(evaluate(tokens('A+1'), memory).value).toBe('6')
    expect(evaluate(tokens('2Ans+Aθ'), memory).value).toBe('24')
    expect(evaluate(tokens('Ans→θ'), memory)).toEqual({ value: '7', target: 'θ' })
    expect(evaluate(tokens('B'), memory).value).toBe('0')
  })

  it.each([
    ['1+', 'SYNTAX', 2],
    ['9−7', 'SYNTAX', 1],
    ['9×-7', 'SYNTAX', 2],
    ['1.2.3', 'SYNTAX', 3],
    ['2→3', 'SYNTAX', 2],
    ['1÷0', 'DIVIDE BY 0', 1],
    ['√(−1)', 'NONREAL ANS', 0],
    ['10^100', 'OVERFLOW', 2],
  ])('locates errors for %s', (expression, code, position) => {
    expect(() => run(expression)).toThrow(expect.objectContaining({ code, position }))
  })
})
