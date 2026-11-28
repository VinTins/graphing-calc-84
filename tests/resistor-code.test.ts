import { describe, expect, it } from 'vitest'
import { decodeResistor, encodeResistor } from '../src/resistor-code'

describe('resistor color codes',()=>{
  it('decodes brown-black-red-gold to 1000 Ω ±5%',()=>{
    const code=decodeResistor(['brown','black','red','gold'])
    expect(code.resistance.toString()).toBe('1000')
    expect(code.tolerance).toBe('5')
  })

  it('encodes 4700 Ω ±5% as yellow-violet-red-gold',()=>{
    expect(encodeResistor('4700','5%',4)).toEqual(['yellow','violet','red','gold'])
  })

  it('round-trips 5-band values, small multipliers, and gray tolerance',()=>{
    const five=encodeResistor('237','1',5)
    expect(five).toEqual(['red','orange','violet','black','brown'])
    expect(decodeResistor(five).resistance.toString()).toBe('237')
    const small=decodeResistor(['white','black','silver','grey'])
    expect(small.resistance.toString()).toBe('0.9')
    expect(small.tolerance).toBe('0.05')
    expect(encodeResistor('.9','.05',4)).toEqual(['white','black','silver','gray'])
  })

  it('reports invalid colors and a resistance that needs more significant bands',()=>{
    expect(()=>decodeResistor(['black','red','white','gold'])).toThrow('first band')
    expect(()=>encodeResistor('237','1',4)).toThrow('cannot be encoded exactly')
    expect(()=>encodeResistor('10','3',4)).toThrow('standard resistor tolerance')
  })
})
