import { describe, expect, it } from 'vitest'
import { ieee754View } from '../src/ieee754-viewer'

describe('IEEE 754 viewer',()=>{
  it('reports the required single and double bit patterns',()=>{
    expect(ieee754View('0.1','single')).toEqual({
      sign:'0',exponent:'01111011',mantissa:'10011001100110011001101',hex:'0x3DCCCCCD',classification:'Normal',
    })
    expect(ieee754View('1','single').hex).toBe('0x3F800000')
    expect(ieee754View('0.1','double').hex).toBe('0x3FB999999999999A')
  })

  it('rounds a midpoint directly at each width using ties-to-even',()=>{
    expect(ieee754View('1.000000059604644775390625','single').hex).toBe('0x3F800000')
    expect(ieee754View('1.000000059604644775390625000000001','single').hex).toBe('0x3F800001')
    expect(ieee754View('1.00000000000000011102230246251565404236316680908203125','double').hex)
      .toBe('0x3FF0000000000000')
  })

  it('handles zeros, subnormals, overflow, infinity, and the canonical quiet NaN',()=>{
    expect(ieee754View('−0','double').hex).toBe('0x8000000000000000')
    expect(ieee754View('1e-45','single')).toMatchObject({hex:'0x00000001',classification:'Subnormal'})
    expect(ieee754View('5e-324','double').hex).toBe('0x0000000000000001')
    expect(ieee754View('-1e-9999','single').hex).toBe('0x80000000')
    expect(ieee754View('1e9999','single').hex).toBe('0x7F800000')
    expect(ieee754View('-Infinity','double').hex).toBe('0xFFF0000000000000')
    expect(ieee754View('NaN','single').hex).toBe('0x7FC00000')
    expect(()=>ieee754View('1/3','double')).toThrow('decimal number')
  })
})
