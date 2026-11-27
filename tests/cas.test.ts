import { describe, expect, it, vi } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { CasClient, CAS_TIMEOUT } from '../src/cas-client'
import { casNames, casToken } from '../src/cas-commands'
import { compileCas } from '../src/cas-input'
import { casPresentation } from '../src/cas-output'
import { catalogFor } from '../src/catalog'
import { initialModes, modeRows } from '../src/modes'
import { menus } from '../src/menus'

const compile = (tokens:string[], mode:'AUTO'|'EXACT'|'APPROX'='AUTO')=>compileCas(tokens,'0',new Set(),mode)
const actions={backup(){},restore(){},reset(){}}

function worker() {
  const events = {
    onmessage: null as Worker['onmessage'],
    onerror: null as Worker['onerror'],
    onmessageerror: null as Worker['onmessageerror'],
    postMessage: vi.fn(),
    terminate: vi.fn(),
  }
  const create = vi.fn(()=>events)
  const reply=(result:Record<string,unknown>)=>{
    const [{id}]=events.postMessage.mock.lastCall!
    events.onmessage?.call(events as unknown as Worker,new MessageEvent('message',{data:{id,...result}}))
  }
  return {events,create,reply,client:new CasClient(create)}
}

describe('CAS expression adapter',()=>{
  it('translates implicit products, MathPrint fractions, radicals, and powers safely',()=>{
    expect(compile(['2','X','+','mp:frac','1','mp:next','3','mp:end']).expression).toBe('2*x+((1)/(3))')
    expect(compile(['mp:sqrt','8','mp:end']).expression).toBe('sqrt(8)')
    expect(compile(['X','mp:pow','2','mp:end','+','1']).expression).toBe('x^(2)+1')
    expect(()=>compile(['cas-result:read(a)'])).toThrow('ERR:SYNTAX')
    expect(()=>compile(['1','+'])).toThrow('ERR:SYNTAX')
  })

  it('keeps AUTO decimals, makes EXACT decimals rational, and forces approximations with the command',()=>{
    expect(compile(['.','2','5']).expression).toBe('.25')
    expect(compile(['.','2','5'],'EXACT').expression).toBe('(25/10^2)')
    expect(compile(['π','cas:►Approx'],'EXACT').expression).toBe('evalf(pi)')
    expect(compile(['cas:exact','.','2','5',')'],'APPROX').expression).toBe('exact(.25)')
  })

  it('keeps a requested factor or partial-fraction form while simplifying surrounding arithmetic',()=>{
    expect(compile(['cas:factor','X','²','-','1',')']).preserveForm).toBe(true)
    expect(compile(['cas:propFrac','1','÷','X',')','cas:►Approx']).preserveForm).toBe(true)
    expect(compile(['cas:factor','X','²','-','1',')','+','1']).preserveForm).toBe(false)
  })

  it('passes systems and function definitions, with named solutions and deletion',()=>{
    expect(compile(['cas:Solve system','{','X','+','Y','=','3',',','X','-','Y','=','1','}',',','{','X',',','Y','}',')'])).
      toMatchObject({expression:'solve([x+y=3,x-y=1],[x,y])',solutions:['x','y']})
    expect(compile(['cas:Define','F','(','X',')','=','X','²','+','1'])).
      toMatchObject({assignment:'f',parameters:['x'],expression:'x^2+1'})
    expect(compile(['cas:DelVar','X',',','Y']).remove).toEqual(['x','y'])
    expect(compile(['cas:nSolve','X','²','=','2',',','X','=','1',')'])).toMatchObject({
      expression:'fsolve(x^2=2,x,1)',numericSolve:true,
    })
  })

  it('presents stacked MathPrint answers, solution separators, and 10-digit approximation',()=>{
    const modes=initialModes('CLASSIC')
    expect(casPresentation('sqrt(2)/2',modes).box).toEqual(['mp:frac','mp:sqrt','2','mp:end','mp:next','2','mp:end'])
    expect(casPresentation('[2,3]',modes,['x']).shown).toBe('x=2 or x=3')
    expect(casPresentation('[[2,1]]',modes,['x','y']).shown).toBe('x=2 and y=1')
    expect(casPresentation('0.707106781187',modes).shown).toBe('.7071067812')
  })

  it('lists each command in the CAS app and active Catalog without changing the basic Catalog',()=>{
    const tokens=casNames.map(casToken)
    expect(menus.cas.flatMap(tab=>tab.items.map(item=>item.token))).toEqual(tokens)
    expect(catalogFor(true).map(item=>item.token)).toEqual(expect.arrayContaining(tokens))
    expect(catalogFor(false).some(item=>item.token==='cas:solve')).toBe(false)
  })
})

describe('CAS lifecycle',()=>{
  it('never creates a worker for standard calculator behavior',()=>{
    const {client,create}=worker(),store=createCalculatorStore()
    const calc=new Calculator(store,actions,()=>{},()=>{},client)
    for (const key of ['variable','add','1','enter']) calc.press(key)
    expect(store.state.home.transcript.at(-1)?.shown).toBe('1')
    expect(create).not.toHaveBeenCalled()
  })

  it('only starts the worker when enabled and restarts it after ON cancellation',async()=>{
    const {client,create,events,reply}=worker(),store=createCalculatorStore()
    const calc=new Calculator(store,actions,()=>{},()=>{},client)
    store.patch({modes:{...store.state.modes,cas:'ON'}})
    calc.resumeCas()
    expect(calc.casStatus).toBe('Loading CAS…')
    expect(create).toHaveBeenCalledTimes(1)
    reply({engine:'Giac'})
    await vi.waitFor(()=>expect(calc.casStatus).toBe(''))
    calc.press('variable');calc.press('enter')
    expect(calc.casStatus).toBe('Calculating…')
    calc.press('on')
    await vi.waitFor(()=>expect(store.state.screen).toMatchObject({kind:'error',code:'BREAK'}))
    expect(events.terminate).toHaveBeenCalledTimes(1)
    calc.press('2');calc.press('enter')
    expect(create).toHaveBeenCalledTimes(2)
    reply({result:'x',approximate:'x'})
    await vi.waitFor(()=>expect(store.state.home.transcript.at(-1)?.shown).toBe('x'))
  })

  it('terminates the worker after exactly 10 seconds',async()=>{
    vi.useFakeTimers()
    try {
      const {client,events}=worker(),fail=vi.fn()
      const promise=client.request({expression:'x',degrees:false,numeric:true,bindings:[]}).catch(fail)
      await vi.advanceTimersByTimeAsync(CAS_TIMEOUT-1)
      expect(events.terminate).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1)
      await promise
      expect(events.terminate).toHaveBeenCalledOnce()
      expect(fail).toHaveBeenCalledWith(expect.objectContaining({code:'ITERATIONS'}))
    } finally {vi.useRealTimers()}
  })

  it('migrates a schema 9 saved clock row and retains variables and transcript',()=>{
    const store=createCalculatorStore(),calc=new Calculator(store,actions,()=>{})
    for (const key of ['5','store','variable','enter']) calc.press(key)
    const original=store.snapshot()
    const {cas:_cas,...slices}=original.slices
    const {cas:_setting,exactApprox:_approx,...oldModes}=store.state.modes
    store.restore({schemaVersion:9,slices:{...slices,modes:oldModes,screen:{kind:'mode',row:14,column:0}}})
    expect(store.state.modes).toMatchObject({cas:'OFF',exactApprox:'AUTO'})
    expect(store.state.cas).toEqual({bindings:{}})
    expect(store.state.screen).toEqual({kind:'mode',row:modeRows.length,column:0})
    expect(store.state.memory.variables.X).toBe('5')
    expect(store.state.home.transcript.at(-1)?.shown).toBe('5')
  })

  it('validates saved CAS data and resets definitions and modes from MEM',()=>{
    const store=createCalculatorStore(),calc=new Calculator(store,actions,()=>{})
    store.patch({cas:{bindings:{q:{name:'q',expression:'sqrt(2)'}},ans:'sqrt(2)'},
      modes:{...store.state.modes,cas:'ON',exactApprox:'EXACT'}})
    const backup=store.snapshot()
    const other=createCalculatorStore()
    other.restore(backup)
    expect(other.state.cas).toEqual(store.state.cas)
    expect(other.state.modes.exactApprox).toBe('EXACT')
    expect(()=>other.restore({...backup,slices:{...backup.slices,cas:{bindings:{q:{expression:'read(a)'}}}}})).toThrow()
    expect(other.snapshot()).toEqual(backup)
    for (const key of ['second','add','1','2']) calc.press(key)
    expect(store.state.cas).toEqual({bindings:{}})
    expect(store.state.modes.cas).toBe('OFF')
    for (const key of ['second','add','6']) calc.press(key)
    expect(store.state.screen.kind).toBe('about')
  })
})
