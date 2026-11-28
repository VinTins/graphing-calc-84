import { ohmQuantities, solveOhm, timeConstants, voltageDivider } from './engineering-circuits'
import { booleanAnalysis } from './engineering-logic'
import type { EngineeringAttempt, EngineeringTool } from './engineering-state'
import { formatAnswer } from './format'
import { ieee754View, type FloatPrecision } from './ieee754-viewer'
import type { Modes } from './modes'
import { decodeResistor, encodeResistor } from './resistor-code'

const electricalUnits={V:'V',I:'A',R:'Ω',P:'W'} as const
const element=<K extends keyof HTMLElementTagNameMap>(tag:K,text?:string):HTMLElementTagNameMap[K]=>{
  const node=document.createElement(tag)
  if (text!==undefined) node.textContent=text
  return node
}

function rows(parent:HTMLElement,values:readonly (readonly [string,string])[]):void {
  const list=element('dl')
  for (const [label,value] of values) list.append(element('dt',label),element('dd',value))
  parent.append(list)
}

export function paintEngineeringResult(panel:HTMLElement,tool:EngineeringTool,modes:Modes,attempt:EngineeringAttempt):void {
  panel.replaceChildren()
  const {fields}=attempt
  const display=(value:{toString():string})=>formatAnswer(value.toString(),modes)
  try {
    if (tool==='ohm') {
      const values=solveOhm(fields)
      rows(panel,ohmQuantities.map(name=>[name,display(values[name])+' '+electricalUnits[name]]))
    } else if (tool==='divider') {
      rows(panel,[['Vout',display(voltageDivider(fields.vin,fields.r1,fields.r2))+' V']])
    } else if (tool==='time') {
      const kind=fields.kind==='RC'?'RC':'RL'
      const result=timeConstants(kind,fields.r,kind==='RC'?fields.c:fields.l)
      rows(panel,[['τ',display(result.tau)+' s'],['5τ',display(result.fiveTau)+' s']])
    } else if (tool==='resistor') {
      if (fields.direction==='encode') {
        const bands=encodeResistor(fields.resistance,fields.tolerance,fields.count==='5'?5:4)
        rows(panel,[['Bands',bands.join(' · ')]])
      } else {
        const bands=[fields.first,fields.second,...(fields.count==='5'?[fields.third]:[]),fields.multiplier,fields.toleranceBand]
        const result=decodeResistor(bands)
        rows(panel,[['Resistance',display(result.resistance)+' Ω'],['Tolerance','±'+result.tolerance+'%']])
      }
    } else if (tool==='transform') {
      if (attempt.transform?.kind==='error') throw new Error(attempt.transform.text)
      if (attempt.transform) rows(panel,[['Result',attempt.transform.text]])
    } else if (tool==='logic') {
      const analysis=booleanAnalysis(fields.expression)
      rows(panel,[['Simplified',analysis.simplified]])
      const table=element('table'),heading=table.createTHead().insertRow(),body=table.createTBody()
      table.setAttribute('aria-label','Truth table')
      for (const name of [...analysis.variables,'Result']) {
        const column=element('th',name)
        column.scope='col'
        heading.append(column)
      }
      for (const {inputs,value} of analysis.rows) {
        const row=body.insertRow()
        for (const cell of [...inputs,value]) row.insertCell().textContent=cell?'1':'0'
      }
      panel.append(table)
    } else {
      const bits=ieee754View(fields.value,fields.precision as FloatPrecision)
      rows(panel,[['Hex',bits.hex],['Sign',bits.sign],['Exponent',bits.exponent],['Mantissa',bits.mantissa],['Class',bits.classification]])
    }
  } catch (cause) {
    const warning=element('p',cause instanceof Error?cause.message:'Unable to calculate this result.')
    warning.setAttribute('role','alert')
    panel.append(warning)
  }
}
