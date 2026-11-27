import { describe,expect,it } from 'vitest'
import { BasicMachine } from '../src/basic-machine'
import { tokenizeBasicExpression,type WorkingState } from '../src/basic-expression'
import { createCalculatorStore } from '../src/calculator-state'
import { Calculator } from '../src/calculator'
import { newRun,type ProgramRun } from '../src/program-runtime-state'

const source=(...lines:string[][])=>lines

function fixture(body:string[][],other:Record<string,string[][]>={}) {
  const store=createCalculatorStore(), machine=new BasicMachine()
  store.patch({program:{...store.state.program,programs:{MAIN:body,...other}}})
  const state:WorkingState={...store.state},run=newRun('MAIN')
  const go=(key:()=>number=()=>0,now=0)=>{
    for(let i=0;i<200&&run.status==='running'&&!run.pending;i++)machine.step(state,run,key,now)
    expect(run.status==='done'||run.pending).toBeTruthy()
  }
  return {state,run,go,machine,store}
}

describe('TI-BASIC programs',()=>{
  it('uses nested If/Then/Else, single-line If and inclusive descending For loops',()=>{
    const {state,go}=fixture(source(['0','→','A'],['For(',...tokenizeBasicExpression('I,3,1,-1)')],
      ['If','I','>','1'],['Then'],['A','+','I','→','A'],['Else'],['A','+','1','0','→','A'],['End'],['End'],
      ['If','0',':','9','→','B'],['If','1',':','2','→','B']))
    go()
    expect(state.memory.variables).toMatchObject({A:'15',B:'2',I:'0'})
  })

  it('uses pre-test While, post-test Repeat, Goto, labels, program calls and Return',()=>{
    const {state,run,go}=fixture(source(['0','→','A'],['While','A','<','2'],['prgm:INC'],['End'],
      ['Repeat','A','≥','3'],['prgm:INC'],['End'],['Goto','A'],['9','→','A'],['Lbl','A'],['Disp','A'],['Stop'],['Disp','9']),
      {INC:source(['A','+','1','→','A'],['Return'],['0','→','A'])})
    go()
    expect(run.lines[0]).toBe('3')
    expect(state.memory.variables.A).toBe('3')
  })

  it('supports a program Menu jump, Prompt, labeled Input, strings and a resumable Pause',()=>{
    const {state,run,go,machine}=fixture(source(
      ['Menu(','"','G','O','"',',','"','N','O','"',',','N',',','"','Y','E','S','"',',','Y',')'],
      ['Lbl','N'],['Stop'],['Lbl','Y'],['ClrHome'],['Prompt','A',',','B'],
      ['Input','"','N','A','M','E','"',',','Str1'],
      ['Output(','1',',','1',',','A','+','B',')'],['Pause','Str1'],['Disp','length(','Str1',')']))
    go()
    const menu=run.pending
    if(menu?.kind!=='menu')throw new Error('Expected menu')
    menu.selected=1
    machine.enter(run,state);go()
    for(const draft of [['2'],['3'],['J','O']]) {
      const pending=(run as ProgramRun).pending
      if(pending?.kind!=='input')throw new Error('Expected program input')
      pending.draft=draft
      machine.enter(run,state);go()
    }
    expect(run.pending).toEqual({kind:'pause'})
    expect(run.lines).toContain('JO')
    expect(state.program.strings.Str1).toBe('JO')
    machine.enter(run,state);go()
    expect(run.lines).toContain('2')
  })

  it('updates shared variables and records getKey, timed wait, drawings and picture recall',()=>{
    const {state,run,go,machine}=fixture(source(
      ['getKey','→','K'],['ClrDraw'],['Line(',...tokenizeBasicExpression('0,0,2,2)')],
      ['Circle(',...tokenizeBasicExpression('0,0,1)')],['Pxl-On(',...tokenizeBasicExpression('4,5)')],
      ['pxl-Test(',...tokenizeBasicExpression('4,5)'),'→','P'],['StoPic','1'],['ClrDraw'],['RclPic','1'],
      ['Wait','2'],['DispGraph']))
    go(()=>105,100)
    expect(state.memory.variables).toMatchObject({K:'105',P:'1'})
    expect(run.pending).toEqual({kind:'wait',until:2100})
    expect(run.graphics.map(item=>item.type)).toEqual(['line','circle','point'])
    machine.enter(run,state);go()
    expect(run.surface).toBe('graph')
  })

  it('runs a PRGM entry, backs up an active pause, restores it and completes using ENTER',()=>{
    const {store}=fixture(source(['Disp','4'],['Pause'],['5','→','A']))
    const calc=new Calculator(store,{backup(){},restore(){},reset(){}},()=>{})
    for(const key of ['program','1','enter'])calc.press(key)
    expect(store.state.program.run?.pending).toEqual({kind:'pause'})
    const reopened=createCalculatorStore()
    reopened.restore(store.snapshot())
    const restored=new Calculator(reopened,{backup(){},restore(){},reset(){}},()=>{})
    restored.resumeProgram()
    restored.press('enter')
    expect(reopened.state.program.run?.status).toBe('done')
    expect(reopened.state.program.run?.lines[0]).toBe('4')
    expect(reopened.state.memory.variables.A).toBe('5')
  })

  it('returns ERR:LABEL and Goto selects the source line and colon-delimited cursor',()=>{
    const {store}=fixture(source(['1','→','B'],['0',':','Goto','Z']))
    const calc=new Calculator(store,{backup(){},restore(){},reset(){}},()=>{})
    for(const key of ['program','1','enter'])calc.press(key)
    expect(store.state.screen).toMatchObject({kind:'error',code:'LABEL',at:2})
    calc.press('2')
    expect(store.state.program.editor).toMatchObject({line:1,cursor:2})
    expect(store.state.memory.variables.B).toBe('1')
  })
})
