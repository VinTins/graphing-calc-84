import { describe, expect, it } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { D } from '../src/numbers'
import { anova, fTest, goodnessOfFit, independence, oneMean, oneProportion, sample, slopeInference, twoMeans, twoProportions } from '../src/stat-tests'
import { pairs } from '../src/statistics'

const d=(n:number|string)=>new D(n)

describe('STAT TESTS',()=>{
  it('performs one-sample z and t tests and confidence intervals',()=>{
    const data={mean:d(11),sd:d(2),n:d(4)}
    const z=oneMean('normal',data,{sigma:d(2),null:d(10),alt:1})
    expect(z.values.z.toString()).toBe('1')
    expect(z.values.p.toNumber()).toBeCloseTo(.15865525393146,12)
    const t=oneMean('t',{mean:d(1),sd:d(1),n:d(2)},{null:d(1).minus(d(1).div(d(2).sqrt())),alt:0})
    expect(t.values.p.toNumber()).toBeCloseTo(.5,11)
    const zInterval=oneMean('normal',data,{confidence:d('.95'),sigma:d(2)})
    expect(zInterval.values.Lower.toNumber()).toBeCloseTo(9.04003601546,10)
    const tInterval=oneMean('t',data,{confidence:d('.95')})
    expect(tInterval.values.Upper.toNumber()).toBeCloseTo(14.1824463053,9)
  })

  it('performs two-sample procedures with known, pooled, and Welch errors',()=>{
    const a={mean:d(11),sd:d(2),n:d(4)}, b={mean:d(9),sd:d(3),n:d(6)}
    const z=twoMeans('normal',a,b,{sigmas:[d(2),d(3)],alt:-1})
    expect(z.values.z.toNumber()).toBeCloseTo(2/Math.sqrt(2.5),12)
    expect(z.values.p.toNumber()).toBeGreaterThan(.8)
    const welch=twoMeans('t',a,b,{confidence:d('.95')})
    expect(welch.values.df.toNumber()).toBeCloseTo(2.5**2/(1/3+2.25/5),11)
    const pooled=twoMeans('t',a,b,{pooled:true})
    expect(pooled.values.df.toString()).toBe('8')
    const variance=fTest(a,b,-1)
    expect(variance.values.F.toNumber()).toBeCloseTo(4/9,12)
    expect(variance.values.p.toNumber()).toBeGreaterThan(0)
  })

  it('performs one- and two-proportion tests and intervals',()=>{
    const test=oneProportion([d(60),d(100)],{null:d('.5'),alt:1})
    expect(test.values.z.toString()).toBe('2')
    expect(test.values.p.toNumber()).toBeCloseTo(.02275013194818,12)
    expect(oneProportion([d(60),d(100)],{confidence:d('.95')}).values.Lower.toNumber()).toBeCloseTo(.503981766473,10)
    const both=twoProportions([d(60),d(100)],[d(45),d(100)],{alt:0})
    expect(both.values.z.toNumber()).toBeCloseTo(.15/Math.sqrt(.525*.475*.02),11)
    expect(twoProportions([d(60),d(100)],[d(45),d(100)],{confidence:d('.95')}).values.Upper.toNumber())
      .toBeCloseTo(.15+1.95996398454005*Math.sqrt((.24+.2475)/100),12)
  })

  it('performs chi-square tests, produces expected counts and rejects invalid tables',()=>{
    const gof=goodnessOfFit(['40','60'],['50','50'])
    expect(gof.values['χ²'].toString()).toBe('4')
    expect(gof.values.p.toNumber()).toBeCloseTo(.04550026389636,12)
    const table=independence(['15','5','5','15'],2,2)
    expect(table.expected).toEqual(['10','10','10','10'])
    expect(table.values['χ²'].toString()).toBe('10')
    expect(()=>independence(['1','2'],2,2)).toThrow(/INVALID DIM/)
  })

  it('performs ANOVA and regression slope inference with finite diagnostics',()=>{
    const test=anova([['1','2','3'],['4','5','6'],['7','8','9']])
    expect(test.values.F.toString()).toBe('27')
    expect(test.values.p.toString()).toBe('0.001')
    const data=pairs(['1','2','3','4','5'],['1','3','4','7','10'])
    const testSlope=slopeInference(data,{alt:1})
    expect(testSlope.values.b.toString()).toBe('2.2')
    expect(testSlope.values.df.toString()).toBe('3')
    expect(testSlope.values.p.toNumber()).toBeLessThan(.01)
    const range=slopeInference(data,{confidence:d('.95')}).values
    expect(range.Lower.toNumber()).toBeLessThan(2.2)
    expect(range.Upper.toNumber()).toBeGreaterThan(2.2)
    expect(sample(['1','2','3']).sd.toString()).toBe('1')
  })

  it('submits a keypad Z-Test from summary statistics and draws both tails',()=>{
    const store=createCalculatorStore()
    const calc=new Calculator(store,{backup(){},restore(){},reset(){}},()=>undefined)
    const press=(...ids:string[])=>ids.forEach(id=>calc.press(id))
    press('stat','right','right','1','right','enter','1','0','enter','2','enter','1','1','enter','4','enter','enter','down','enter')
    expect(store.state.stats.result?.values).toContainEqual(['z','1'])
    expect(store.state.stats.shade).toMatchObject({function:'ShadeNorm',arguments:['-1e99','-1'],second:['1','1e99']})
    expect(store.state.screen).toEqual({kind:'graph'})
  })
})
