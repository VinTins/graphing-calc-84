import { describe, expect, it } from 'vitest'
import { runTransform, transformCommand } from '../src/engineering-transforms'

describe('Engineering transforms',()=>{
  it('compiles calculator notation to Giac without user bindings or angle-mode conversion',async()=>{
    const command=transformCommand('laplace','e^(−2t)','T','s')
    expect(command).toBe('laplace((exp(1)^(-2*t)),t,s)')
    const result=await runTransform({request:async request=>{
      expect(request).toEqual({expression:command,degrees:false,numeric:false,bindings:[]})
      return {result:'1/(s+2)'}
    }},'laplace','e^(−2t)','T','s')
    expect(result).toBe('1/(s+2)')
  })

  it('supports angular-frequency notation and requires distinct variables and a pure expression',()=>{
    expect(transformCommand('ifourier','4/(ω^2+4)','ω','t')).toBe('ifourier((4/(w^2+4)),w,t)')
    expect(()=>transformCommand('fourier','t','t','t')).toThrow('different')
    expect(()=>transformCommand('laplace','123->X','t','s')).toThrow('without Ans or storage')
    expect(()=>transformCommand('laplace','getenv("HOME")','t','s')).toThrow('symbolic expression')
  })
})
