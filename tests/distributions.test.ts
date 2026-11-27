import { describe, expect, it } from 'vitest'
import { evaluateDistribution, quantile } from '../src/distributions'
import { formatAnswer } from '../src/format'
import { evaluate } from '../src/math'
import { asReal, D, real } from '../src/numbers'

describe('distributions',()=>{
  it('matches the required normalcdf, invNorm and binompdf display vectors',()=>{
    expect(formatAnswer(evaluate(['normalcdf(','neg','1',',','1',')']).value)).toBe('.6826894921')
    expect(formatAnswer(evaluate(['invNorm(','.','9','7','5',')']).value)).toBe('1.959963985')
    expect(formatAnswer(evaluate(['binompdf(','1','0',',','.','5',',','5',')']).value)).toBe('.24609375')
  })

  it('uses LEFT, RIGHT and CENTER, gives the two central bounds and retains small tail areas',()=>{
    expect(evaluate(['invNorm(','.','9','5',',','0',',','1',',','CENTER',')']).value)
      .toBe('["-1.9599639845401","1.9599639845401"]')
    expect(quantile('normal',new D('1e-10')).toNumber()).toBeCloseTo(-6.36134090240406,12)
    expect(asReal(evaluateDistribution('normalcdf',[real(8),real(9)],0),0).toNumber()).toBeCloseTo(6.21983198586583e-16,23)
    const right=evaluateDistribution('invNorm',[real('.025'),real(0),real(1),real(1)],0)
    expect(asReal(right,0).toNumber()).toBeCloseTo(1.95996398454005,12)
  })

  it('evaluates Student t, chi-square and F density and cumulative functions',()=>{
    const d=(name:Parameters<typeof evaluateDistribution>[0],...input:number[])=>asReal(evaluateDistribution(name,input.map(real),0),0).toNumber()
    expect(d('invT',.975,9)).toBeCloseTo(2.2621571627982044,12)
    expect(d('tpdf',0,1)).toBeCloseTo(.318309886184,12)
    expect(d('tcdf',-1,1,1)).toBeCloseTo(.5,12)
    expect(d('χ²pdf',2,2)).toBeCloseTo(.183939720586,12)
    expect(d('χ²cdf',0,2,2)).toBeCloseTo(.632120558829,12)
    expect(d('Fpdf',1,4,4)).toBeCloseTo(.375,12)
    expect(d('Fcdf',0,1,4,4)).toBeCloseTo(.5,12)
  })

  it('computes discrete probabilities, list outputs, and the inverse binomial cutoff',()=>{
    const d=(name:Parameters<typeof evaluateDistribution>[0],...input:number[])=>asReal(evaluateDistribution(name,input.map(real),0),0).toNumber()
    expect(d('invBinom',.95,30,.5)).toBe(19)
    expect(d('binomcdf',30,.5,19)).toBeCloseTo(.9506314266473055,12)
    expect(d('poissonpdf',2,3)).toBeCloseTo(.180447044315,12)
    expect(d('poissoncdf',2,3)).toBeCloseTo(.857123460499,12)
    expect(d('geometpdf',.4,6)).toBeCloseTo(.031104,12)
    expect(d('geometcdf',.5,3)).toBe(.875)
    expect(evaluate(['binompdf(','2',',','.','5',')']).value).toBe('["0.25","0.5","0.25"]')
    expect(evaluate(['poissonpdf(','2',',','{','0',',','1','}',')']).value.startsWith('[')).toBe(true)
  })

  it('rejects invalid parameters and returns a shading command with its area',()=>{
    expect(()=>evaluateDistribution('normalpdf',[real(0),real(0),real(-1)],0)).toThrow(/DOMAIN/)
    expect(()=>evaluateDistribution('normalcdf',[real(1),real(-1)],0)).toThrow(/DOMAIN/)
    expect(()=>evaluateDistribution('invT',[real('.975')],0)).toThrow(/ARGUMENT/)
    const result=evaluate(['ShadeNorm(','neg','1',',','1',')'])
    expect(result.shade).toEqual({function:'ShadeNorm',arguments:['-1','1']})
    expect(formatAnswer(result.value)).toBe('.6826894921')
  })
})
