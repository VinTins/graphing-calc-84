import { describe, expect, it } from 'vitest'
import { formatAnswer } from '../src/format'
import { evaluate } from '../src/math'

const matrices={'[A]':[['1','2'],['3','4']],'[B]':[['2','0'],['1','2']],'[C]':[['1','2','3'],['2','4','6']],
  '[D]':[['1e-60','0','0'],['0','1e-60','0'],['0','0','1e60']]}
const memory={ans:'0',variables:{},matrices}
const run=(...tokens:string[])=>evaluate(tokens,memory)
const shown=(...tokens:string[])=>{
  const result=run(...tokens)
  return formatAnswer(result.value,undefined,result.presentation)
}

describe('matrix expressions',()=>{
  it('reads and stores matrices and individual elements with one-based indices',()=>{
    expect(shown('[A]')).toBe('[[1 2][3 4]]')
    expect(shown('[A]','(','2',',','1',')')).toBe('3')
    expect(run('[A]','→','[J]').matrices).toEqual({'[J]':matrices['[A]']})
    expect(run('7','→','[A]','(','2',',','1',')').matrices).toEqual({'[A]':[['1','2'],['7','4']]})
    expect(run('{','3',',','1','}','→','dim(','[A]',')').matrices).toEqual({'[A]':[['1'],['3'],['0']]})
    expect(matrices['[A]'][1][0]).toBe('3')
  })

  it('parses nested brackets and closing brackets in function arguments',()=>{
    const literal=['[','[','1',',','2',']','[','3',',','4',']',']']
    expect(shown('det(',...literal,')')).toBe('−2')
    expect(shown(...literal,'ᵀ')).toBe('[[1 3][2 4]]')
    expect(()=>run(...literal.slice(0,-1))).toThrow(/SYNTAX/)
    expect(()=>run('[','[','1',']','[','2',',','3',']',']')).toThrow(/INVALID DIM/)
  })

  it('performs scalar and matrix arithmetic, powers, inverse and equality',()=>{
    expect(shown('[A]','+','[B]')).toBe('[[3 2][4 6]]')
    expect(shown('[A]','-','[B]')).toBe('[[−1 2][2 2]]')
    expect(shown('[A]','×','[B]')).toBe('[[4 4][10 8]]')
    expect(shown('2','[A]')).toBe('[[2 4][6 8]]')
    expect(shown('[A]','÷','2')).toBe('[[.5 1][1.5 2]]')
    expect(shown('neg','[A]')).toBe('[[−1 −2][−3 −4]]')
    expect(shown('[A]','²')).toBe('[[7 10][15 22]]')
    expect(shown('[A]','^','0')).toBe('[[1 0][0 1]]')
    expect(shown('[A]','⁻¹')).toBe('[[−2 1][1.5 −.5]]')
    expect(shown('[A]','^','neg','1')).toBe('[[−2 1][1.5 −.5]]')
    expect(shown('[A]','=','[A]')).toBe('1')
    expect(shown('[A]','≠','[B]')).toBe('1')
  })

  it('implements all matrix math commands before list conversions',()=>{
    expect(shown('det(','[A]',')')).toBe('−2')
    expect(shown('dim(','[C]',')')).toBe('{2 3}')
    expect(shown('identity(','2',')')).toBe('[[1 0][0 1]]')
    expect(run('randM(','1',',','2',')').seed).toBeDefined()
    expect(shown('augment(','[A]',',','[B]',')')).toBe('[[1 2 2 0][3 4 1 2]]')
    expect(shown('cumSum(','[A]',')')).toBe('[[1 2][4 6]]')
    expect(shown('ref(','[C]',')')).toBe('[[1 2 3][0 0 0]]')
    expect(shown('rref(','[A]',')')).toBe('[[1 0][0 1]]')
    expect(shown('rowSwap(','[A]',',','1',',','2',')')).toBe('[[3 4][1 2]]')
    expect(shown('row+(','[A]',',','1',',','2',')')).toBe('[[1 2][4 6]]')
    expect(shown('*row(','2',',','[A]',',','1',')')).toBe('[[2 4][3 4]]')
    expect(shown('*row+(','2',',','[A]',',','1',',','2',')')).toBe('[[1 2][5 8]]')
    expect(shown('round(','[A]','÷','3',',','2',')')).toBe('[[.33 .67][1 1.33]]')
    expect(shown('[A]','÷','2','►Frac')).toBe('[[1/2 1][3/2 2]]')
  })

  it('keeps a representable determinant when intermediate terms are outside the display range',()=>{
    expect(run('det(','[D]',')').value).toBe('1e-60')
  })

  it('reports dimension, singularity, and data type errors at the operation',()=>{
    expect(()=>run('[A]','+','[C]')).toThrow(expect.objectContaining({code:'DIM MISMATCH',position:1}))
    expect(()=>run('[C]','²')).toThrow(/INVALID DIM/)
    expect(()=>run('augment(','[A]',',','[B]',')','^','1')).toThrow(/INVALID DIM/)
    expect(()=>run('rref(','[C]','ᵀ',')')).toThrow(/INVALID DIM/)
    expect(()=>run('rref(','[C]',')','⁻¹')).toThrow(/INVALID DIM/)
    expect(()=>run('[','[','1',',','2',']','[','2',',','4',']',']','⁻¹')).toThrow(/SINGULAR MAT/)
    expect(()=>run('[A]','→','A')).toThrow(/DATA TYPE/)
    expect(()=>run('[I]')).toThrow(/UNDEFINED/)
  })
})
