import { digitColors, multiplierColors, toleranceColors } from './resistor-code'
import type { Slice } from './state-store'
import { record } from './state-values'

export const engineeringTools={
  ohm:'Ohm’s law & power',
  divider:'Voltage divider',
  time:'RC / RL time constants',
  resistor:'Resistor color codes',
  transform:'Laplace / Fourier',
  logic:'Boolean logic',
  ieee:'IEEE 754 viewer',
} as const
export type EngineeringTool=keyof typeof engineeringTools
export const engineeringMenu=Object.entries(engineeringTools) as [EngineeringTool,string][]
export const isEngineeringTool=(value:unknown):value is EngineeringTool=>
  typeof value==='string'&&Object.hasOwn(engineeringTools,value)

export const transformChoices={
  laplace:{label:'Laplace',from:'t',to:'s'},
  ilaplace:{label:'Inverse Laplace',from:'s',to:'t'},
  fourier:{label:'Fourier',from:'t',to:'w'},
  ifourier:{label:'Inverse Fourier',from:'w',to:'t'},
} as const
export type Transform=keyof typeof transformChoices

const options=(values:readonly string[])=>values.map(value=>({value,label:value}))
interface Field {label:string; initial:string; options?:{value:string;label:string}[]; wide?:boolean}
export const engineeringFieldLimit=512
const text=(label:string,initial='',wide=false):Field=>({label,initial,wide})
const choice=(label:string,initial:string,items:Field['options']):Field=>({label,initial,options:items})
const resistorTolerances=Object.values(toleranceColors)
const specs:Record<EngineeringTool,Record<string,Field>>={
  ohm:{V:text('Voltage V (V)'),I:text('Current I (A)'),R:text('Resistance R (Ω)'),P:text('Power P (W)')},
  divider:{vin:text('Input Vin (V)'),r1:text('Top R1 (Ω)'),r2:text('Bottom R2 (Ω)')},
  time:{kind:choice('Circuit','RC',options(['RC','RL'])),r:text('Resistance R (Ω)'),
    c:text('Capacitance C (F)'),l:text('Inductance L (H)')},
  resistor:{
    direction:choice('Convert','decode',[{value:'decode',label:'Colors to resistance'},{value:'encode',label:'Resistance to colors'}]),
    count:choice('Bands','4',options(['4','5'])),
    first:choice('Band 1','brown',options(digitColors.slice(1))),second:choice('Band 2','black',options(digitColors)),
    third:choice('Band 3','black',options(digitColors)),multiplier:choice('Multiplier','red',options(multiplierColors)),
    toleranceBand:choice('Tolerance band','gold',options(Object.keys(toleranceColors))),
    resistance:text('Resistance (Ω)'),tolerance:choice('Tolerance (%)','5',options(resistorTolerances)),
  },
  transform:{kind:choice('Transform','laplace',Object.entries(transformChoices).map(([value,{label}])=>({value,label}))),
    expression:text('Expression','',true),from:text('Input variable','t'),to:text('Output variable','s')},
  logic:{expression:text('Boolean expression','',true)},
  ieee:{precision:choice('Precision','single',[{value:'single',label:'Single · 32 bits'},{value:'double',label:'Double · 64 bits'}]),
    value:text('Decimal value')},
}

export type EngineeringFields=Record<string,string>
export interface EngineeringAttempt {
  fields:EngineeringFields
  transform?:{kind:'result'|'error';text:string}
}
export interface EngineeringState {
  drafts:Record<EngineeringTool,EngineeringFields>
  attempts:Partial<Record<EngineeringTool,EngineeringAttempt>>
}

export const initialEngineering=():EngineeringState=>({
  drafts:Object.fromEntries(engineeringMenu.map(([tool])=>[tool,Object.fromEntries(
    Object.entries(specs[tool]).map(([name,field])=>[name,field.initial]))])) as EngineeringState['drafts'],
  attempts:{},
})

export function engineeringFields(tool:EngineeringTool,draft:EngineeringFields):[string,Field][] {
  return Object.entries(specs[tool]).filter(([name])=>{
    if (tool==='time') return name!==(draft.kind==='RC'?'l':'c')
    if (tool!=='resistor'||name==='direction'||name==='count') return true
    if (draft.direction==='encode') return name==='resistance'||name==='tolerance'
    return name!=='resistance'&&name!=='tolerance'&&(name!=='third'||draft.count==='5')
  })
}

export function validEngineeringField(tool:EngineeringTool,name:string,value:unknown):value is string {
  const field=Object.hasOwn(specs[tool],name)?specs[tool][name]:undefined
  return field!==undefined&&typeof value==='string'&&value.length<=engineeringFieldLimit&&
    (!field.options||field.options.some(option=>option.value===value))
}

function readFields(tool:EngineeringTool,saved:unknown):EngineeringFields {
  const data=record(saved)
  return Object.fromEntries(Object.keys(specs[tool]).map(name=>{
    const value=data[name]
    if (!validEngineeringField(tool,name,value)) throw new Error('Invalid saved Engineering field.')
    return [name,value]
  }))
}

export const engineeringSlice:Slice<EngineeringState>={
  initial:initialEngineering,
  read(value) {
    const saved=record(value),drafts=record(saved.drafts),attempts=record(saved.attempts)
    return {
      drafts:Object.fromEntries(engineeringMenu.map(([tool])=>[tool,readFields(tool,drafts[tool])])) as EngineeringState['drafts'],
      attempts:Object.fromEntries(Object.entries(attempts).map(([tool,input])=>{
        if (!isEngineeringTool(tool)) throw new Error('Invalid saved Engineering tool.')
        const attempt=record(input)
        const fields=readFields(tool,attempt.fields)
        if (tool!=='transform') return [tool,{fields}]
        const transform=record(attempt.transform)
        if ((transform.kind!=='result'&&transform.kind!=='error')||
            typeof transform.text!=='string'||!transform.text.length||transform.text.length>8192)
          throw new Error('Invalid saved transform result.')
        return [tool,{fields,transform:{kind:transform.kind,text:transform.text}}]
      })),
    }
  },
}
