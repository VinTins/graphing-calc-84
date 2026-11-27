import { describe, expect, it } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { formatWord } from '../src/cas-base'
import { casTabs } from '../src/cas-commands'
import { physicalConstants } from '../src/cas-constants'
import { compileCas } from '../src/cas-input'
import { isCasExpression } from '../src/cas-state'
import { quantityText, targetUnitLabel } from '../src/cas-units'
import { catalogFor } from '../src/catalog'
import { formatPhasor } from '../src/format'
import { initialModes, modeRows } from '../src/modes'
import { D } from '../src/numbers'

const compile=(tokens:string[],bits=32)=>compileCas(tokens,'0',new Set(),'AUTO',true,bits)

describe('CAS integer words',()=>{
  it('compiles literal prefixes, explicit and inherited bases, and rejects invalid digits',()=>{
    expect(compile(['2','5','5','cas:►Hex'])).toMatchObject({expression:'gc_word(255,32)',radix:16})
    expect(compile(['cas:0b','1','0','1','0','cas:►Dec'])).toMatchObject({expression:'gc_word((10),32)',radix:10})
    expect(compile(['cas:0h','F','F','and','cas:0h','0','F']).radix).toBe(16)
    expect(()=>compile(['cas:0b','1','2'])).toThrow('ERR:SYNTAX')
    expect(()=>compile(['cas:0h'])).toThrow('ERR:SYNTAX')
  })

  it('uses bitwise precedence and preserves normal CAS boolean syntax outside BASE',()=>{
    expect(compile(['1','cas:or','2','cas:and','3']).expression).toBe('gc_word(gc_bits(1,gc_bits(2,3,0),1),32)')
    expect(compile(['1','=','1','and','2','=','2']).expression).toBe('1=1 and 2=2')
    expect(compile(['1','=','1','cas:and','2','=','2']).expression).toBe('1=1 and 2=2')
    expect(compile(['cas:rotate','cas:0b','1',')'],8)).toMatchObject({expression:'gc_word(gc_rotate(gc_word((1),8),-1,8),8)',radix:2})
    expect(catalogFor(true).find(item=>item.label==='►Dec')?.token).toBe('cas:►Dec')
    expect(catalogFor(false).find(item=>item.label==='►Dec')?.token).toBe('►Dec')
  })

  it('formats all word widths in signed decimal and unsigned binary and hexadecimal',()=>{
    for (const bits of [8,16,32,64]) {
      const maximum=((1n<<BigInt(bits))-1n).toString()
      expect(formatWord(maximum,10,bits)).toBe('−1')
      expect(formatWord('-1',16,bits)).toBe('0h'+'F'.repeat(bits/4))
      expect(formatWord('-1',2,bits)).toBe('0b'+'1'.repeat(bits))
    }
    expect(()=>formatWord('2.5',16,32)).toThrow('ERR:DATA TYPE')
  })

  it('migrates M9 mode and CAS menu positions without losing the saved values',()=>{
    const source=createCalculatorStore(),target=createCalculatorStore()
    source.patch({modes:{...source.state.modes,cas:'ON',showIntegrationConstant:'OFF'},cas:{bindings:{},ans:'5/6'}})
    const {wordSize:_new,...modes}=source.state.modes
    const slices={...source.snapshot().slices,modes}
    target.restore({schemaVersion:11,slices:{...slices,screen:{kind:'mode',row:17,column:0}}})
    expect(target.state.modes).toMatchObject({cas:'ON',showIntegrationConstant:'OFF',wordSize:'32-bit'})
    expect(target.state.cas.ans).toBe('5/6')
    expect(target.state.screen).toEqual({kind:'mode',row:modeRows.length,column:0})
    target.restore({schemaVersion:11,slices:{...slices,screen:{kind:'menu',group:'cas',tab:2,selected:1}}})
    expect(target.state.screen).toEqual({kind:'menu',group:'cas',tab:Object.keys(casTabs).indexOf('OTHER'),selected:1})
    // The schema 11 deployment showed factor at index 83.
    target.restore({schemaVersion:11,slices:{...slices,screen:{kind:'catalog',origin:'home',cas:true,selected:83}}})
    const screen=target.state.screen
    expect(screen.kind==='catalog'&&catalogFor(true)[screen.selected].label).toBe('factor(')
  })

  it('validates word size on restore and restores the default on RAM reset',()=>{
    const store=createCalculatorStore(),copy=createCalculatorStore()
    store.patch({modes:{...store.state.modes,wordSize:'64-bit'}})
    copy.restore(store.snapshot())
    expect(copy.state.modes.wordSize).toBe('64-bit')
    expect(()=>copy.restore({...store.snapshot(),slices:{...store.snapshot().slices,modes:{...store.state.modes,wordSize:'24-bit'}}})).toThrow('Invalid mode')
    const calc=new Calculator(copy,{backup(){},restore(){},reset(){}},()=>{})
    for (const key of ['second','add','1','2']) calc.press(key)
    expect(copy.state.modes.wordSize).toBe('32-bit')
  })
})

describe('phasor and resistance tools',()=>{
  it('formats phasors with the selected angle unit and handles negative angles',()=>{
    const modes=initialModes(),z={re:new D(3),im:new D(4)}
    expect(formatPhasor(z,modes)).toBe('5∠.927295218')
    expect(formatPhasor(z,{...modes,angle:'DEGREE'})).toBe('5∠53.13010235°')
    expect(formatPhasor({...z,im:z.im.neg()},{...modes,angle:'DEGREE'})).toBe('5∠−53.13010235°')
    expect(compile(['3','+','4','i','►Polar'])).toMatchObject({expression:'3+4*i',phasor:'polar'})
  })

  it('compiles parallel resistance with two or more exact or symbolic arguments',()=>{
    expect(compile(['cas:par','6',',','3',')']).expression).toBe('(1/(1/(6)+1/(3)))')
    expect(compile(['cas:par','X',',','3',',','2',')']).expression).toBe('(1/(1/(x)+1/(3)+1/(2)))')
    expect(()=>compile(['cas:par','1',')'])).toThrow('ERR:ARGUMENT')
  })
})

describe('engineering units',()=>{
  it('compiles SI and US units, including compound targets, and rejects malformed targets',()=>{
    expect(compile(['5','cas:_ft','cas:►Unit','cas:_m'])).toMatchObject({expression:'mksa((5*(_ft))/((_m)))',
      unitTarget:{expression:'(_m)',label:'m'}})
    expect(compile(['1','cas:_in','cas:►Unit','cas:_cm']).expression).toContain('_inch')
    expect(compile(['1','cas:_gal','cas:►Unit','cas:_L']).expression).toContain('_galUS')
    expect(compile(['1','cas:_cd','cas:►Unit','cas:_lm']).expression).toBe('normal(exact(mksa((1*(_qzcd))/((_qzcd)))))')
    expect(targetUnitLabel(['cas:_m','÷','cas:_s','mp:pow','2','mp:end'])).toBe('m/s²')
    expect(()=>compile(['1','cas:_m','cas:►Unit','X'])).toThrow('ERR:UNIT')
  })

  it('formats numerical unit results, normalizes compound names, and validates stored quantities',()=>{
    const modes=initialModes()
    expect(quantityText('1.524_m',modes)).toBe('1.524_m')
    expect(quantityText('9.80665_(m*s^-2.0)',modes)).toBe('9.80665_m/s²')
    expect(quantityText('0.75_galUS',modes)).toBe('.75_gal')
    expect(quantityText('599584916_(m*s*s^-1.0)',modes)).toBe('599584916_m')
    expect(quantityText('1_(m*m^-1.0)',modes)).toBe('1')
    expect(quantityText('gc_integral_c',modes)).toBeUndefined()
    expect(isCasExpression('9.80665_(m*s^-2.0)')).toBe(true)
    expect(isCasExpression('1.524_m+read(a)')).toBe(false)
  })

  it('uses the absolute temperature offset only in tmpCnv and validates temperature types',()=>{
    const args=['1','0','0',',','cas:_°C',',','cas:_°F',')']
    expect(compile(['cas:tmpCnv',...args])).toMatchObject({expression:'((100)+(27315/100))*(1)/(5/9)-(45967/100)',
      unitTarget:{label:'°F',temperatureScale:'5/9',temperatureOffset:'45967/100'}})
    expect(compile(['cas:ΔtmpCnv',...args]).unitTarget?.temperatureOffset).toBe('0')
    expect(()=>compile(['cas:tmpCnv','1',',','cas:_ft',',','cas:_°F',')'])).toThrow('ERR:UNIT')
  })
})

describe('physical constants',()=>{
  it('uses the exact post-2019 SI reference values and the CODATA vacuum values',()=>{
    expect(Object.fromEntries(Object.entries(physicalConstants).map(([name,item])=>[name,item.value]))).toEqual({
      _c:'299792458',_q:'1.602176634e-19',_h:'6.62607015e-34',_k:'1.380649e-23',
      _NA:'6.02214076e23',_e0:'8.8541878188e-12',_mu0:'1.25663706127e-6',_g:'9.80665',
    })
    expect(compile(['cas:_q']).expression).toBe('((1602176634/10^28)*(_C))')
    expect(compile(['cas:_c','×','2','cas:_s']).expression).toBe('(299792458*(_m/_s))*2*(_s)')
    expect(compile(['cas:_g']).expression).not.toBe(compile(['cas:_gm']).expression)
    expect(compile(['cas:_h']).expression).not.toBe(compile(['cas:_hr']).expression)
    for (const name of Object.keys(physicalConstants)) {
      expect(catalogFor(true).find(item=>item.label===name)?.token).toBe('cas:'+name)
      expect(catalogFor(false).some(item=>item.label===name)).toBe(false)
    }
  })
})
