import { describe,expect,it } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { initialModes } from '../src/modes'
import { evaluate } from '../src/math'

function setup() {
  const store=createCalculatorStore()
  const calc=new Calculator(store,{backup(){},restore(){},reset(){}},()=>{})
  const press=(...ids:string[])=>ids.forEach(id=>calc.press(id))
  return {store,press}
}

describe('VARS',()=>{
  it('pastes a Window variable and stores a value using the Home expression entry point',()=>{
    const {store,press}=setup()
    press('vars','1','1','enter')
    expect(store.state.memory.ans).toBe('-10')
    press('negate','5','store','vars','1','1','enter')
    expect(store.state.graph.windows.FUNC?.Xmin).toBe('-5')
    press('vars','6','2','enter')
    expect(store.state.memory.ans).toBe('1')
  })

  it('pastes statistics result variables and selects Y-VARS and COLOR',()=>{
    const {store,press}=setup()
    store.patch({stats:{...store.state.stats,result:{title:'LinReg(ax+b)',values:[['a','2'],['b','0']]}}})
    press('vars','5','right','right','2','enter')
    expect(store.state.memory.ans).toBe('2')
    press('vars','right','1','1')
    expect(store.state.home.input).toEqual(['Y1'])
    press('clear','vars','left','1','enter')
    expect(store.state.memory.ans).toBe('10')
  })
})

describe('DRAW',()=>{
  it('plots a line and saves and recalls a picture from the STO tab',()=>{
    const {store,press}=setup()
    press('second','program','2','0','comma','0','comma','1','comma','1','close','enter')
    expect(store.state.screen.kind).toBe('graph')
    expect(store.state.program.drawing[0]).toMatchObject({type:'line',points:[['0','0'],['1','1']]})
    press('second','program','left','1','1','enter','second','program','1','enter')
    expect(store.state.program.drawing).toEqual([])
    press('second','program','left','2','1','enter')
    expect(store.state.program.drawing).toEqual(store.state.program.pictures['1'])
  })

  it('stores and recalls a graph database and persists a pen drawing across saves',()=>{
    const {store,press}=setup()
    press('negate','5','store','vars','1','1','enter','second','program','left','3','1','enter')
    press('negate','2','store','vars','1','1','enter','second','program','left','4','1','enter')
    expect(store.state.graph.windows.FUNC?.Xmin).toBe('-5')
    press('second','program','alpha','apps','enter','right','up','clear')
    expect(store.state.program.drawing).toHaveLength(2)
    const restored=createCalculatorStore()
    restored.restore(store.snapshot())
    expect(restored.state.program.graphDatabases['1'].graph.windows.FUNC?.Xmin).toBe('-5')
    expect(restored.state.program.drawing).toEqual(store.state.program.drawing)
  })
})

describe('ANGLE',()=>{
  it('enters degrees, minutes, and seconds with the keypad and converts back to DMS',()=>{
    const {store,press}=setup()
    store.patch({modes:{...store.state.modes,angle:'DEGREE'}})
    press('1','2','second','apps','1','3','0','second','apps','2','3','6','alpha','add','second','apps','4','enter')
    expect(store.state.memory.ans).toBe('12.51')
    expect(store.state.home.transcript.at(-1)?.shown).toBe('12°30′36″')
  })
  it('applies rectangular and polar conversions element by element to lists',()=>{
    const memory={ans:'0',variables:{},lists:{L1:['3','5'],L2:['4','12']}}
    expect(evaluate(['R►Pr(','L1',',','L2',')'],memory).value).toBe('["5","13"]')
    expect(evaluate(['P►Ry(','2',',','9','0',')'],memory,{...initialModes(),angle:'DEGREE'}).value).toBe('2')
  })
})
