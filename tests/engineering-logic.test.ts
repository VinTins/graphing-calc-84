import { describe, expect, it } from 'vitest'
import { booleanAnalysis } from '../src/engineering-logic'

describe('Boolean logic',()=>{
  it('eliminates an irrelevant variable and shows exactly two true XOR rows',()=>{
    expect(booleanAnalysis('(A and B) or (A and not B)').simplified).toBe('A')
    const xor=booleanAnalysis('A xor B')
    expect(xor.variables).toEqual(['A','B'])
    expect(xor.rows.map(row=>row.value)).toEqual([false,true,true,false])
  })

  it('handles precedence, Unicode, constants, and malformed expressions',()=>{
    expect(booleanAnalysis('not A and A or true').simplified).toBe('1')
    expect(booleanAnalysis('A ∧ ¬A').simplified).toBe('0')
    expect(booleanAnalysis('A or B and C').rows[4].value).toBe(true)
    expect(()=>booleanAnalysis('A and (B or)')).toThrow('near character')
    expect(()=>booleanAnalysis('A B')).toThrow('near character')
    expect(()=>booleanAnalysis('A or B or C or D or E or F or G')).toThrow('at most six')
  })

  it('enumerates six variables and preserves every result after minimizing',()=>{
    const original=booleanAnalysis('(F xor E) and (A or C) or (B and not D)')
    expect(original.rows).toHaveLength(64)
    const reduced=booleanAnalysis(original.simplified)
    for (const [index,row] of original.rows.entries()) {
      const projected=reduced.variables.reduce((value,name)=>(value<<1)+Number(row.inputs[original.variables.indexOf(name)]),0)
      expect(reduced.rows[projected].value, 'truth table row '+index).toBe(row.value)
    }
  })
})
