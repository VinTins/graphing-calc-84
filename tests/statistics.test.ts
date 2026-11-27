import { describe, expect, it } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { GraphMath } from '../src/graph-math'
import { D, pi } from '../src/numbers'
import { pairs, regression, summary } from '../src/statistics'

function setup() {
  const store=createCalculatorStore()
  const calc=new Calculator(store,{backup(){},restore(){},reset(){}},()=>undefined)
  store.patch({stats:{...store.state.stats,lists:{...store.state.stats.lists,L1:['1','2','3'],L2:['2','4','6']}}})
  const press=(...ids:string[])=>ids.forEach(id=>calc.press(id))
  return {store,press}
}

describe('STAT CALC',()=>{
  it('computes 1-Var and 2-Var summaries with weighted inputs and quartiles',()=>{
    const x=['1','2','3'],y=['2','4','6']
    const result=summary(x)
    expect(result).toMatchObject({'x̄':new D(2),'Σx²':new D(14),Sx:new D(1),n:new D(3),Q1:new D(1),Med:new D(2),Q3:new D(3)})
    const paired=summary(x,y,['1','2','1'])
    expect(paired).toMatchObject({'x̄':new D(2),'ȳ':new D(4),n:new D(4),'Σxy':new D(36),maxY:new D(6)})
  })

  it('calculates a=2, b=0 for LinReg(ax+b) on the keypad and stores its graph',()=>{
    const {store,press}=setup()
    press('stat','right','4','enter','enter','enter','right','enter','enter')
    expect(store.state.stats.result).toEqual({title:'LinReg(ax+b)',values:[['a','2'],['b','0']]})
    expect(store.state.stats.lists['∟RESID']).toEqual(['0','0','0'])
    const {graph,modes,memory,stats}=store.state
    expect(new GraphMath(graph,modes,memory,stats).point(0,new D(3)).y.toString()).toBe('6')
    expect(store.state.screen).toEqual({kind:'stats'})
  })

  it('pastes raw CALC commands with wizards off and keeps two-variable statistics scrollable',()=>{
    const {store,press}=setup()
    store.patch({modes:{...store.state.modes,wizards:'OFF'}})
    press('stat','right','2')
    expect(store.state.home.input).toEqual(['2-Var Stats'])
    press('second','1','comma','second','2','enter','down')
    expect(store.state.stats.result?.values).toContainEqual(['Σxy','28'])
    expect(store.state.stats.view).toMatchObject({panel:'result',row:1})
  })

  it('uses optional diagnostic coefficients and returns the median-median line',()=>{
    const {store,press}=setup()
    store.patch({modes:{...store.state.modes,diagnostics:'ON'}})
    press('stat','right','8','up','enter')
    expect(store.state.stats.result?.values).toEqual([['a','0'],['b','2'],['r²','1'],['r','1']])
    const x=['1','2','3','4','5','6'],y=['2','4','6','8','10','12']
    expect(regression('Med-Med',pairs(x,y)).values).toEqual({a:new D(2),b:new D(0)})
  })

  it('fits quadratic, cubic and quartic polynomials to known coefficients',()=>{
    const x=['-3','-2','-1','0','1','2','3']
    for(const [name,coefficients] of [['QuadReg',[2,-3,1]],['CubicReg',[1,2,-1,0]],['QuartReg',[2,0,-3,1,4]]] as const) {
      const y=x.map(value=>coefficients.reduce((soFar,k)=>soFar.times(value).plus(k),new D(0)).toString())
      const fit=regression(name,pairs(x,y))
      Object.values(fit.values).forEach((coefficient,i)=>expect(coefficient.toNumber()).toBeCloseTo(coefficients[i],9))
      expect(fit.diagnostics['R²'].toNumber()).toBeCloseTo(1,10)
    }
  })

  it('fits log, exponential, and power regressions to independent generated data',()=>{
    const x=['1','2','3','4','5','6']
    for(const [name,expected,fn] of [
      ['LnReg',[3,2],(x:InstanceType<typeof D>)=>x.ln().times(2).plus(3)],
      ['ExpReg',[2,3],(x:InstanceType<typeof D>)=>new D(3).pow(x).times(2)],
      ['PwrReg',[4,2],(x:InstanceType<typeof D>)=>x.pow(2).times(4)],
    ] as const) {
      const fit=regression(name,pairs(x,x.map(value=>fn(new D(value)).toString())))
      Object.values(fit.values).forEach((value,i)=>expect(value.toNumber()).toBeCloseTo(expected[i],10))
    }
  })

  it('fits logistic and sinusoidal models and validates insufficient data',()=>{
    const x=Array.from({length:13},(_,i)=>String(i))
    const y=x.map(value=>new D(12).div(new D('.8').times(new D(value).times('-.5').exp()).plus(1)).toString())
    const fit=regression('Logistic',pairs(x,y))
    expect(fit.values.a.toNumber()).toBeCloseTo(.8,6)
    expect(fit.values.b.toNumber()).toBeCloseTo(.5,6)
    expect(fit.values.c.toNumber()).toBeCloseTo(12,6)
    const period=new D(6)
    const wave=x.map(value=>new D(value).times(pi).div(3).plus('.3').sin().times(2).plus(4).toString())
    const sin=regression('SinReg',pairs(x,wave),{period})
    expect(sin.values.a.toNumber()).toBeCloseTo(2,5)
    expect(sin.values.b.toNumber()).toBeCloseTo(Math.PI/3,5)
    expect(sin.values.c.toNumber()).toBeCloseTo(.3,5)
    expect(sin.values.d.toNumber()).toBeCloseTo(4,5)
    expect(()=>regression('QuartReg',pairs(['1','2'],['1','2']))).toThrow(/STAT/)
  })

  it('drops manual and QuickPlot points and stores the fitted equation and data',()=>{
    const {store,press}=setup()
    press('stat','right','alpha','inverse','enter','enter','enter','right','up','enter')
    expect(store.state.stats.result).toMatchObject({title:'Manual-Fit',values:[['a','1'],['b','0']]})
    press('stat','right','alpha','sin','enter','enter','enter','enter','right','up','enter','clear')
    expect(store.state.stats.result?.title).toBe('QuickPlot & Fit-EQ')
    expect(store.state.stats.lists).toMatchObject({'∟QPX':['0','0.5'],'∟QPY':['0','0.5']})
  })
})
