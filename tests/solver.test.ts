import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { CalcError } from '../src/errors'
import { D, zero } from '../src/numbers'
import { openPersistence } from '../src/persistence'
import { solveEquation } from '../src/solver-math'
import { initialSolver } from '../src/solver-state'

const d=(n:number|string)=>new D(n)
const defaultBounds:[InstanceType<typeof D>,InstanceType<typeof D>]=[d('-1e99'),d('1e99')]

function setup() {
  const store=createCalculatorStore()
  const calc=new Calculator(store,{backup(){},restore(){},reset(){}},()=>undefined)
  return {store,press:(...keys:string[])=>keys.forEach(key=>calc.press(key))}
}

describe('numeric root finding',()=>{
  it('uses the guess and bounds to choose a root and converges on a repeated root',()=>{
    const pos=solveEquation(x=>[x.pow(2),d(4)],d(1.7),[d(0),d(4)])
    const neg=solveEquation(x=>[x.pow(2),d(4)],d(-1.7),[d(-4),d(0)])
    expect(pos.value.toNumber()).toBeCloseTo(2,11)
    expect(neg.value.toNumber()).toBeCloseTo(-2,11)
    expect(solveEquation(x=>[x.minus(3).pow(2),zero],d(1.5),[d(0),d(5)]).value.toNumber()).toBeCloseTo(3,11)
    expect(solveEquation(x=>[x,d('1e-24')],zero,defaultBounds).value.toString()).toBe('1e-24')
  })

  it('checks the bounds and guess and rejects a pole masquerading as a root',()=>{
    expect(()=>solveEquation(x=>[x,zero],zero,[d(1),d(0)])).toThrow(/BOUND/)
    expect(()=>solveEquation(x=>[x,zero],zero,[d(1),d(2)])).toThrow(/BAD GUESS/)
    expect(()=>solveEquation(x=>[d(1).div(x.minus('.123')),zero],zero,[d(-1),d(1)])).toThrow(/NO SIGN CHNG/)
    expect(()=>solveEquation(x=>[x.pow(2).plus(1),zero],zero,[d(-1),d(1)])).toThrow(/NO SIGN CHNG/)
  })

  it('searches into a valid domain when the guess itself is undefined',()=>{
    const root=solveEquation(x=>{
      if(x.lte(0))throw new CalcError('DOMAIN',0)
      return [x.ln(),zero]
    },zero,[d(-2),d(3)])
    expect(root.value.toString()).toBe('1')
  })
})

describe('Numeric Solver controls',()=>{
  it('opens from MATH and ALPHA ENTER and stores the MathPrint result in X',()=>{
    const {store,press}=setup()
    press('math','up','enter','2','variable','add','6','enter','1','0','enter','alpha','enter')
    expect(store.state.solver.result).toEqual({variable:'X',value:'2',residual:'0'})
    expect(store.state.memory.variables.X).toBe('2')
    press('second','mode','variable','add','1','enter')
    expect(store.state.memory.ans).toBe('3')
    press('alpha','enter')
    expect(store.state.screen).toEqual({kind:'solver'})
    expect(store.state.solver.result?.value).toBe('2')
  })

  it('uses the Classic zero form, chooses a variable and honors stored values and bounds',()=>{
    const {store,press}=setup()
    store.patch({modes:{...store.state.modes,entry:'CLASSIC',entryExplicit:true}})
    press('alpha','enter','alpha','math','add','variable','subtract','1','0','enter','3','enter','alpha','enter')
    expect(store.state.solver.sides).toEqual([['0'],['A','+','X','-','1','0']])
    expect(store.state.memory.variables).toMatchObject({A:'3',X:'7'})
    press('clear','clear','variable','square','subtract','4','enter','negate','1','enter',
      'second','open','negate','5','comma','negate','1','second','close','up','alpha','enter')
    expect(store.state.solver.bounds).toEqual(['-5','-1'])
    expect(Number(store.state.memory.variables.X)).toBeCloseTo(-2,11)
  })

  it('returns to the correct equation side on a syntax error',()=>{
    const {store,press}=setup()
    press('alpha','enter','variable','enter','1','add','enter')
    expect(store.state.screen).toMatchObject({kind:'error',code:'SYNTAX',fromSolver:true})
    press('2')
    expect(store.state.solver).toMatchObject({stage:'equation',row:1,cursor:2})
    press('1','enter','graph')
    expect(store.state.solver.result?.value).toBe('2')
  })

  it('recovers the active equation and result through an old save migration, restart and reset',async()=>{
    const {store,press}=setup()
    press('9','enter')
    const {solver:_new,matrix:_matrix,...legacy}=store.snapshot().slices
    const name=crypto.randomUUID(),disk=await openPersistence(store,{name})
    disk.restore(JSON.stringify({schemaVersion:6,slices:legacy}))
    expect(store.state.solver).toEqual(initialSolver())
    expect(store.state.memory.ans).toBe('9')
    press('alpha','enter','variable','square','enter','4','enter','1')
    const snapshot=store.snapshot()
    expect(await disk.flush()).toBe(true)
    disk.close()
    const reopened=setup(),next=await openPersistence(reopened.store,{name})
    expect(reopened.store.snapshot()).toEqual(snapshot)
    reopened.press('alpha','enter')
    expect(Number(reopened.store.state.solver.result?.value)).toBeCloseTo(2,11)
    const backup=next.backup()
    reopened.store.reset()
    expect(reopened.store.state.solver).toEqual(initialSolver())
    next.restore(backup)
    expect(Number(reopened.store.state.solver.result?.value)).toBeCloseTo(2,11)
    next.close()
  })
})
