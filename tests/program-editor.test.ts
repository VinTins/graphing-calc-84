import 'fake-indexeddb/auto'
import {describe,expect,it,vi} from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { openPersistence } from '../src/persistence'
import { initialPrograms } from '../src/program-state'

function setup() {
  const store=createCalculatorStore()
  const notice=vi.fn()
  const calc=new Calculator(store,{backup(){},restore(){},reset(){}},()=>undefined,notice)
  return {store,notice,press:(...ids:string[])=>ids.forEach(id=>calc.press(id))}
}

describe('program editor',()=>{
  it('creates a program and inserts control, I/O, math and DRAW tokens',()=>{
    const {store,press}=setup()
    press('program','left','1','math','enter','program','1','variable','second','math','1','1','enter',
      'program','right','3','variable','enter','second','program','2','1','comma','2')
    expect(store.state.program.programs.A).toEqual([['If','X','=','1'],['Disp','X'],['Line(','1',',','2']])
    expect(store.state.program.editor).toMatchObject({line:2,cursor:4})
    press('second','mode','program','1')
    expect(store.state.home.input).toEqual(['prgm:A'])
  })

  it('inserts, splits, and deletes lines and preserves token boundaries during editing',()=>{
    const {store,press}=setup()
    press('program','left','1','math','enter','1','add','2','second','left','right','enter')
    expect(store.state.program.programs.A).toEqual([['1'],['+','2']])
    press('second','delete','3','second','right','alpha','graph','2')
    expect(store.state.program.programs.A).toEqual([['1'],[],['3','+','2']])
    press('alpha','graph','3','second','left','delete')
    expect(store.state.program.programs.A).toEqual([['1'],['+','2']])
  })

  it('rejects a duplicate name and requires confirmation before deleting a program',()=>{
    const {store,notice,press}=setup()
    press('program','left','1','math','enter','second','mode','program','left','1','math','enter')
    expect(notice).toHaveBeenCalledWith('ERR:DUPLICATE')
    press('second','mode','program','right','delete','enter')
    expect(store.state.program.programs.A).toEqual([[]])
    press('delete','2')
    expect(store.state.program.programs).toEqual({})
  })

  it('migrates a schema 7 calculator and resumes the exact line and cursor after restart or restore',async()=>{
    const {store,press}=setup()
    press('7','enter')
    const {program:_new,...slices}=store.snapshot().slices
    const name=crypto.randomUUID(), disk=await openPersistence(store,{name})
    disk.restore(JSON.stringify({schemaVersion:7,slices}))
    expect(store.state.program).toEqual(initialPrograms())
    expect(store.state.memory.ans).toBe('7')
    press('program','left','1','math','enter','1','store','variable','enter','5','add','3','left','second','delete')
    const snapshot=store.snapshot(),backup=disk.backup()
    expect(await disk.flush()).toBe(true)
    disk.close()
    const restored=setup(),opened=await openPersistence(restored.store,{name})
    expect(restored.store.snapshot()).toEqual(snapshot)
    restored.press('9')
    expect(restored.store.state.program.programs.A[1]).toEqual(['5','+','9','3'])
    restored.store.reset()
    expect(restored.store.state.program).toEqual(initialPrograms())
    opened.restore(backup)
    expect(restored.store.snapshot()).toEqual(snapshot)
    const invalid=JSON.parse(backup)
    invalid.slices.program.programs.A=[['invalid program token']]
    expect(()=>opened.restore(JSON.stringify(invalid))).toThrow('Invalid saved program tokens.')
    expect(restored.store.snapshot()).toEqual(snapshot)
    opened.close()
  })
})
