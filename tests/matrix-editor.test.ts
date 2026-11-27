import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { initialMatrices } from '../src/matrix-state'
import { openPersistence } from '../src/persistence'

function setup() {
  const store=createCalculatorStore()
  const calc=new Calculator(store,{backup(){},restore(){},reset(){}},()=>undefined)
  return {store,press:(...keys:string[])=>keys.forEach(key=>calc.press(key))}
}

describe('MATRX menus and editor',()=>{
  it('defines [A] through 2nd MATRIX EDIT and evaluates det([A]) through MATH',()=>{
    const {store,press}=setup()
    press('second','inverse','left','1','2','enter','2','enter','1','enter','2','enter','3','enter','4','enter')
    expect(store.state.matrix.values['[A]']).toEqual([['1','2'],['3','4']])
    press('second','mode','second','inverse','right','1','second','inverse','1','close','enter')
    expect(store.state.memory.ans).toBe('-2')
  })

  it('creates a quick MathPrint matrix with F3, leaves it in the expression, and stores it to [B]',()=>{
    const {store,press}=setup()
    press('alpha','zoom','enter','1','right','2','right','3','right','4','right','store','second','inverse','2','enter')
    expect(store.state.matrix.values['[B]']).toEqual([['1','2'],['3','4']])
    expect(store.state.home.transcript.at(-1)?.shown).toBe('[[1 2][3 4]]')
    press('clear','up','enter')
    expect(store.state.home.input).toEqual(['[','[','1',',','2',']','[','3',',','4',']',']'])
  })

  it('evaluates matrices from Y= expressions and lets Goto correct invalid dimensions',()=>{
    const {store,press}=setup()
    press('second','inverse','left','1','0','enter')
    expect(store.state.screen).toMatchObject({kind:'error',code:'INVALID DIM',fromMatrix:true})
    press('2','clear','1','enter','enter','3','enter','y-equations','second','inverse','right','1',
      'second','inverse','1','close','multiply','variable','trace','2','enter')
    expect(store.state.graph.plot?.y).toBe('6')
  })
})

describe('M5 matrix migration and storage',()=>{
  it('migrates schema 6 data and restores a partially edited matrix across restart and backup',async()=>{
    const {store,press}=setup()
    press('5','enter','stat','1','7','enter','second','mode')
    const {matrix:_new,solver:_solver,...legacy}=store.snapshot().slices
    const name=crypto.randomUUID(),disk=await openPersistence(store,{name})
    disk.restore(JSON.stringify({schemaVersion:6,slices:legacy}))
    expect(store.state.matrix).toEqual(initialMatrices())
    expect(store.state.stats.lists.L1).toEqual(['7'])
    expect(store.state.home.transcript[0].result).toBe('5')
    press('second','inverse','left','1','2','enter','3','enter','2','enter','7','add')
    const snapshot=store.snapshot(),backup=disk.backup()
    expect(await disk.flush()).toBe(true)
    disk.close()
    const restored=setup(),opened=await openPersistence(restored.store,{name})
    expect(restored.store.snapshot()).toEqual(snapshot)
    restored.press('3','enter')
    expect(restored.store.state.matrix.values['[A]']).toEqual([['2','10','0'],['0','0','0']])
    restored.store.reset()
    expect(restored.store.state.matrix).toEqual(initialMatrices())
    opened.restore(backup)
    expect(restored.store.snapshot()).toEqual(snapshot)
    const invalid=JSON.parse(backup)
    invalid.slices.matrix.values['[A]']=[['0'],['1','2']]
    expect(()=>opened.restore(JSON.stringify(invalid))).toThrow('Invalid saved matrix row.')
    expect(restored.store.snapshot()).toEqual(snapshot)
    opened.close()
  })
})
