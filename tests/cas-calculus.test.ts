import { describe, expect, it } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { compileCas } from '../src/cas-input'
import { casPresentation } from '../src/cas-output'
import { catalogFor } from '../src/catalog'
import { initialModes, modeRows } from '../src/modes'

const cas=(source:string[],showConstant=true)=>compileCas(source,'0',new Set(),'AUTO',showConstant).expression

describe('CAS calculus inputs and results',()=>{
  it('compiles a derivative, higher derivatives, and an antiderivative order',()=>{
    expect(cas(['cas:d','X','³',',','X',')'])).toBe('diff(x^3,x)')
    expect(cas(['cas:d','X','³',',','X',',','2',')'])).toBe('diff(x^3,x,2)')
    expect(cas(['cas:d','X','³',',','X',',','neg','1',')'])).toBe('integrate(x^3,x)')
  })

  it('scopes the arbitrary constant to indefinite integration and accepts nested calculus',()=>{
    const integral=['cas:∫','2','X',',','X',')']
    expect(cas(integral)).toBe('(integrate(2*x,x)+(gc_integral_c))')
    expect(cas(integral,false)).toBe('integrate(2*x,x)')
    expect(cas(['cas:d',...integral,',','X',')'])).toBe('diff((integrate(2*x,x)+(gc_integral_c)),x)')
    expect(cas(['cas:∫','X','²',',','X',',','0',',','3',')'])).toBe('integrate(x^2,x,0,3)')
    expect(cas(['cas:∫','X',',','X',',','0',')'])).toBe('(integrate(x,x)+(0))')
    expect(()=>cas(['cas:∫','X',',','X',',',')'])).toThrow('ERR:ARGUMENT')
    expect(casPresentation('x^2+gc_integral_c',initialModes()).box).toEqual(['x','mp:pow','2','mp:end','+','C'])
  })

  it('accepts either infinity, signed directions and definite symbolic sums',()=>{
    expect(cas(['cas:limit','X',',','X',',','neg','cas:∞',')'])).toBe('limit(x,x,-(+infinity))')
    expect(cas(['cas:limit','1','÷','X',',','X',',','0',',','neg','2',')'])).toBe('limit(1/x,x,0,sign(-2))')
    expect(cas(['cas:Σ','1','÷','X','²',',','X',',','1',',','cas:∞',')'])).toBe('sum(1/x^2,x,1,(+infinity))')
    expect(casPresentation('+infinity',initialModes()).shown).toBe('∞')
    expect(casPresentation('-infinity',initialModes()).shown).toBe('-∞')
    expect(catalogFor(true).some(item=>item.token==='cas:∞')).toBe(true)
    expect(catalogFor(false).some(item=>item.token==='cas:∞')).toBe(false)
  })

  it('takes a Taylor order and optional center in TI-89 order',()=>{
    expect(cas(['cas:taylor','e','^','X',',','X',',','3',')'])).toContain('convert(taylor(exp(1)^x,x,3,0),polynom)')
    expect(cas(['cas:taylor','e','^','X',',','X',',','3',',','1',')'])).toContain('convert(taylor(exp(1)^x,x,3,1),polynom)')
  })

  it('reads primes and dependent-function conditions inside deSolve',()=>{
    expect(cas(['cas:deSolve','Y','′','=','Y',',','X',',','Y',')'])).toBe("(y=desolve(y'=y,x,y))")
    expect(cas(['cas:deSolve','Y','′','′','+','Y','=','0','and','Y','(','0',')','=','0','and',
      'Y','′','(','0',')','=','1',',','X',',','Y',')'])).toBe("(y=desolve([y''+y=0,y(0)=0,y'(0)=1],x,y))")
    expect(()=>cas(['cas:deSolve','Y','′','′','′','=','Y',',','X',',','Y',')'])).toThrow('ERR:ARGUMENT')
    expect(casPresentation('y=(gc_ode_c*exp(x))',initialModes()).shown).toBe('y=C*e^x')
  })
})

describe('Show +C saved mode',()=>{
  it('migrates a schema 10 backup with CAS state and an open MODE clock row',()=>{
    const source=createCalculatorStore(),target=createCalculatorStore()
    source.patch({modes:{...source.state.modes,cas:'ON',exactApprox:'EXACT'},
      cas:{bindings:{f:{name:'f',parameters:['x'],expression:'x^2+1'}},ans:'5/6'},
      home:{...source.state.home,input:['cas:∫','X',',','X',')'],cursor:3}})
    const snapshot=source.snapshot()
    const {showIntegrationConstant:_new,...previousModes}=source.state.modes
    target.restore(JSON.parse(JSON.stringify({schemaVersion:10,slices:{...snapshot.slices,modes:previousModes,
      screen:{kind:'mode',row:16,column:0}}})))
    expect(target.state.cas).toEqual(source.state.cas)
    expect(target.state.home).toEqual(source.state.home)
    expect(target.state.modes).toMatchObject({cas:'ON',exactApprox:'EXACT',showIntegrationConstant:'ON'})
    expect(target.state.screen).toEqual({kind:'mode',row:modeRows.length,column:0})
  })

  it('backs up and restores the chosen setting and defaults to ON after RAM reset',()=>{
    const source=createCalculatorStore(),target=createCalculatorStore()
    source.patch({modes:{...source.state.modes,showIntegrationConstant:'OFF'}})
    target.restore(source.snapshot())
    expect(target.state.modes.showIntegrationConstant).toBe('OFF')
    const invalid=source.snapshot()
    invalid.slices.modes={...source.state.modes,showIntegrationConstant:'invalid'}
    expect(()=>target.restore(invalid)).toThrow('Invalid mode')
    expect(target.state.modes.showIntegrationConstant).toBe('OFF')
    const calculator=new Calculator(target,{backup(){},restore(){},reset(){}},()=>{})
    for (const key of ['second','add','1','2']) calculator.press(key)
    expect(target.state.modes.showIntegrationConstant).toBe('ON')
  })
})
