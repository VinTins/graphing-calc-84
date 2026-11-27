import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { describe, expect, it } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { initialGraph } from '../src/graph-state'
import { SCHEMA_VERSION } from '../src/migrations'
import { openPersistence } from '../src/persistence'

describe('M3 saved data',()=>{
  it('migrates schema 4 without losing past calculations and adds blank graph settings',async()=>{
    const current=createCalculatorStore()
    const calc=new Calculator(current,{backup(){},restore(){},reset(){}},()=>undefined)
    for(const key of ['4','enter','clear']) calc.press(key)
    const {graph:_unused,...legacy}=current.snapshot().slices
    const name=crypto.randomUUID()
    const raw=await openDB(name,1,{upgrade:db=>db.createObjectStore('data')})
    await raw.put('data',{schemaVersion:4,slices:legacy},'snapshot')
    const updated=createCalculatorStore()
    const disk=await openPersistence(updated,{name})
    expect(updated.state.home).toEqual(current.state.home)
    expect(updated.state.graph).toEqual(initialGraph())
    expect(await disk.flush()).toBe(true)
    expect((await raw.get('data','snapshot')).schemaVersion).toBe(SCHEMA_VERSION)
    disk.close();raw.close()
  })

  it('round trips equations, graph settings, zoom memory, table and an active CALC prompt',async()=>{
    const name=crypto.randomUUID()
    const store=createCalculatorStore()
    const calc=new Calculator(store,{backup(){},restore(){},reset(){}},()=>undefined)
    const press=(...keys:string[])=>keys.forEach(key=>calc.press(key))
    const disk=await openPersistence(store,{name})
    press('y-equations','variable','square','subtract','4','window','negate','5','enter',
      'zoom','right','2','second','zoom','right','enter','second','window','2','enter',
      'graph','second','trace','2','negate','3','enter')
    const original=store.snapshot()
    const backup=disk.backup()
    expect(await disk.flush()).toBe(true)
    disk.close()

    const restored=createCalculatorStore()
    const next=await openPersistence(restored,{name})
    expect(restored.snapshot()).toEqual(original)
    expect(restored.state.graph.plot?.bounds).toEqual(['-3'])
    restored.reset()
    next.restore(backup)
    expect(restored.snapshot()).toEqual(original)
    next.close()
  })

  it('rejects a corrupted graph cursor without changing the current calculation',async()=>{
    const store=createCalculatorStore()
    const calc=new Calculator(store,{backup(){},restore(){},reset(){}},()=>undefined)
    const disk=await openPersistence(store,{name:crypto.randomUUID()})
    for (const key of ['2','enter','y-equations','variable']) calc.press(key)
    const original=store.snapshot()
    const invalid=JSON.parse(disk.backup())
    invalid.slices.graph.view.row=400
    expect(()=>disk.restore(JSON.stringify(invalid))).toThrow('Invalid saved graph index.')
    expect(store.snapshot()).toEqual(original)
    disk.close()
  })
})
