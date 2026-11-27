import { readFileSync } from 'node:fs'
import { describe,expect,it } from 'vitest'
import { BasicMachine } from '../src/basic-machine'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { readProgramFile,writeProgramFile } from '../src/program-file'
import { newRun } from '../src/program-runtime-state'
import { inputText } from '../src/tokens'

const file=(name:string)=>readFileSync(new URL('./fixtures/programs/'+name+'.8xp',import.meta.url))
const actions={backup(){},restore(){},reset(){}}

describe('calculator program files',()=>{
  it.each(['HELLO','COUNT','COLOR'])('reads and rewrites the %s sample with the same calculator token bytes',name=>{
    const raw=file(name),program=readProgramFile(raw)
    expect(program.name).toBe(name)
    const exportBytes=writeProgramFile(program)
    expect(readProgramFile(exportBytes)).toEqual(program)
    expect([...exportBytes.slice(55,-2)]).toEqual([...raw.subarray(55,-2)])
  })

  it('runs a loop and preserves lower-case string characters from independent fixtures',()=>{
    const store=createCalculatorStore(),machine=new BasicMachine()
    const samples=['HELLO','COUNT'].map(name=>readProgramFile(file(name)))
    const programs=Object.fromEntries(samples.map(({name,lines})=>[name,lines]))
    const state={...store.state,program:{...store.state.program,programs}}
    const hello=newRun('HELLO'),count=newRun('COUNT')
    for(let i=0;i<100;i++) {machine.step(state,hello);machine.step(state,count)}
    expect(hello.lines[0]).toBe('Hello!')
    expect(hello.pending?.kind).toBe('pause')
    expect(count.lines[0]).toBe('15')
    expect(state.memory.variables.S).toBe('15')
  })

  it('reports unsupported tokens on each source line and rejects a corrupt checksum',()=>{
    expect(()=>readProgramFile(file('BADTOK'))).toThrow(/Line 2: 0xBB6A.*Line 3: 0xEF11/u)
    const corrupt=file('HELLO')
    corrupt[corrupt.length-3]^=1
    expect(()=>readProgramFile(corrupt)).toThrow(/checksum/u)
    expect(()=>readProgramFile(corrupt.subarray(0,50))).toThrow(/header/u)
  })

  it('reports the source line of an unsupported export and keeps existing programs on duplicate import',()=>{
    expect(()=>writeProgramFile({name:'BAD',lines:[[],['OpenLib(']]})).toThrow(/Line 2:.*OpenLib/u)
    const store=createCalculatorStore()
    const calc=new Calculator(store,actions,()=>{})
    const program=readProgramFile(file('COUNT'))
    calc.importProgram(program)
    const before=store.snapshot()
    expect(()=>calc.importProgram({...program,lines:[['Stop']]})).toThrow(/COUNT already exists/u)
    expect(store.snapshot()).toEqual(before)
  })

  it('migrates schema 8 without changing programs, variables, or the active editor',()=>{
    const store=createCalculatorStore(),calc=new Calculator(store,actions,()=>{})
    calc.importProgram(readProgramFile(file('HELLO')))
    for(const key of ['4','store','alpha','math','enter','program','right','1','down','right'])calc.press(key)
    const old=store.snapshot()
    const upgraded=createCalculatorStore()
    upgraded.restore({...old,schemaVersion:8})
    expect(upgraded.snapshot()).toEqual(old)
    expect(upgraded.state.memory.variables.A).toBe('4')
    expect(upgraded.state.program.editor).toMatchObject({name:'HELLO',line:1,cursor:1})
    expect(inputText(upgraded.state.program.programs.HELLO[1])).toBe('Disp "Hello!"')
  })
})
