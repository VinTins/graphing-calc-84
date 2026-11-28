import { describe, expect, it } from 'vitest'
import { solveOhm, timeConstants, voltageDivider, type OhmQuantity } from '../src/engineering-circuits'

describe('Engineering circuit tools',()=>{
  it.each([
    {V:'12',R:'4'}, {V:'12',I:'3'}, {V:'12',P:'36'},
    {I:'3',R:'4'}, {I:'3',P:'36'}, {R:'4',P:'36'},
  ] satisfies Partial<Record<OhmQuantity,string>>[])('solves all quantities from %j',input=>{
    const results=solveOhm(input)
    expect(Object.fromEntries(Object.entries(results).map(([key,value])=>[key,value.toString()])))
      .toEqual({V:'12',I:'3',R:'4',P:'36'})
  })

  it('handles a reversed voltage and detects insufficient or inconsistent input',()=>{
    const values=solveOhm({V:'−12',P:'36'})
    expect(values.I.toString()).toBe('-3')
    expect(values.R.toString()).toBe('4')
    expect(solveOhm({I:'0',R:'4'}).P.isZero()).toBe(true)
    expect(()=>solveOhm({V:'0',I:'0'})).toThrow('unique finite')
    expect(()=>solveOhm({V:'12',I:'-3'})).toThrow('Resistance')
    expect(()=>solveOhm({V:'12',I:'3',P:'36'})).toThrow('exactly two')
  })

  it('calculates the divider output without changing the sign of Vin',()=>{
    expect(voltageDivider('12','1000','2000').toString()).toBe('8')
    expect(voltageDivider('-12','1000','2000').toString()).toBe('-8')
    expect(()=>voltageDivider('12','0','0')).toThrow('resistance')
  })

  it('keeps representable circuit answers when an intermediate exponent exceeds the calculator range',()=>{
    expect(voltageDivider('12','9E99','9E99').toString()).toBe('6')
    const {V,I}=solveOhm({R:'1E-90',P:'1E90'})
    expect([V.toString(),I.toString()]).toEqual(['1','1e+90'])
    expect(()=>solveOhm({V:'1E90',I:'1E90'})).toThrow('outside the calculator range')
  })

  it('returns RC and RL values in seconds and computes five time constants',()=>{
    const rc=timeConstants('RC','10000','100E−6')
    const rl=timeConstants('RL','100','.5')
    expect([rc.tau.toString(),rc.fiveTau.toString()]).toEqual(['1','5'])
    expect([rl.tau.toString(),rl.fiveTau.toString()]).toEqual(['0.005','0.025'])
    expect(()=>timeConstants('RL','0','.5')).toThrow('greater than zero')
  })
})
