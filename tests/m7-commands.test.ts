import { describe,expect,it,vi } from 'vitest'
import { BasicExpression } from '../src/basic-expression'
import { BasicMachine } from '../src/basic-machine'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { financeValue,initialFinance } from '../src/finance'
import { evaluate,formatAnswer } from '../src/math'
import { asReal,real } from '../src/numbers'
import { newRun } from '../src/program-runtime-state'

describe('remaining CATALOG calculations',()=>{
  it('matches reference hyperbolic values and rejects inverse-domain errors',()=>{
    const math=(...tokens:string[])=>evaluate(tokens,{ans:'0',variables:{}}).value
    expect(formatAnswer(math('sinh(','0','.','5',')'))).toBe('.5210953055')
    expect(math('acosh(','1',')')).toBe('0')
    expect(()=>math('atanh(','1',')')).toThrow('ERR:DOMAIN')
  })

  it('reads and sets the clock from programs and converts seconds to time parts',()=>{
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date(2025,1,10,17,25,43))
      const store=createCalculatorStore(),machine=new BasicMachine()
      const state={...store.state,program:{...store.state.program,programs:{TIME:[
        ['setDtFmt(','3',')'],['getDtStr(','3',')','→','Str0'],['getTime','→','L1'],['ClockOn'],['Disp','Str0'],
      ]}}}
      const run=newRun('TIME')
      for(let i=0;i<8;i++)machine.step(state,run)
      expect(state.modes.clock).toMatchObject({dateFormat:'YMD',shown:true})
      expect(state.stats.lists.L1).toEqual(['17','25','43'])
      expect(run.lines[0]).toBe('2025/2/10')
      expect(new BasicExpression(state).display(['timeCnv(','9','0','0','6','1',')'])).toBe('{1 1 1 1}')
    } finally {vi.useRealTimers()}
  })

  it('uses signed cash flows, variable frequencies, dates, and annuity modes',()=>{
    const state=initialFinance()
    const amount=(name:string,...values:number[])=>asReal(financeValue(name,values.map(real),state),0)
    expect(amount('tvm_Pmt',360,8.5,100000,0,12,12).toDecimalPlaces(2).toString()).toBe('-768.91')
    expect(amount('tvm_I%',48,10000,-250,0,12,12).toDecimalPlaces(2).toString()).toBe('9.24')
    expect(amount('dbd',12.0123,1.1524).toString()).toBe('45')
    expect(amount('►Eff',8,12).toDecimalPlaces(2).toString()).toBe('8.3')
    expect(asReal(financeValue('npv',[real(0),real(-100),[real(40)],[real(3)]],state),0).toString()).toBe('20')
  })

  it('stores finance variables through APPS VARS and preserves archived variables after RAM reset',()=>{
    const store=createCalculatorStore(),calculator=new Calculator(store,{backup(){},restore(){},reset(){}},()=>{})
    const key=(...ids:string[])=>ids.forEach(id=>calculator.press(id))
    key('1','2','store','apps','right','6','enter')
    expect(store.state.program.finance.values['P/Y']).toBe('12')
    key('5','store','alpha','math','enter')
    store.patch({home:{...store.state.home,input:['Archive','A'],cursor:2}})
    key('enter','second','add','1','2')
    expect(store.state.memory.variables.A).toBe('5')
    expect(store.state.program.finance.values['P/Y']).toBe('1')
    expect(store.state.home.entries).toEqual([])
  })
})
