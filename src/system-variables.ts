import type Decimal from 'decimal.js'
import { CalcError } from './errors'
import { activeWindow,graphModes,standardWindow,windowFields,type GraphMode,type GraphState } from './graph-state'
import type { Modes } from './modes'
import { D,decode,real,type Value } from './numbers'
import { numericTokens } from './graph-controller'
import type { StatsState } from './stats-state'
import { isSystemValue } from './system-labels'

function modeFor(key:string,modes:Modes):GraphMode|undefined {
  if(windowFields[modes.graph].includes(key))return modes.graph
  return graphModes.find(mode=>windowFields[mode].includes(key))
}

export function readSystemVariable(name:string,graph:GraphState,modes:Modes,stats?:StatsState):Value|undefined {
  if(!isSystemValue(name))return undefined
  if(name.startsWith('stat:')) {
    const key=name.slice(5)
    const results=stats?.result?.values??[]
    const match=results.find(([label])=>label===key)??
      results.find(([label])=>label.replace(/[₁₂₃]/gu,n=>String('₀₁₂₃'.indexOf(n)))===key)
    return match?decode(match[1]):undefined
  }
  if(name==='XFact'||name==='YFact')return real(graph.factors[name==='XFact'?0:1])
  if(name==='TblStart'||name==='ΔTbl')return real(name==='TblStart'?graph.table.start:graph.table.step)
  if(name==='TblInput')return graph.table.manual.map(value=>real(value))
  if(name==='ΔX'||name==='ΔY'||name==='TraceStep') {
    const window=activeWindow(graph,modes),axis=name==='ΔY'?'Y':'X'
    return real(new D(window[axis+'max']).minus(window[axis+'min']).div(axis==='X'?264:164))
  }
  const zoom=name.startsWith('Z'),key=zoom?name.slice(1):name,mode=modeFor(key,modes)
  if(!mode)return undefined
  return real((zoom?graph.zoomMemory[mode]:graph.windows[mode])?.[key]??standardWindow(mode,modes.angle)[key])
}

export function storeSystemVariable(name:string,value:Decimal,graph:GraphState,modes:Modes):GraphState {
  const amount=value.toString()
  if(name==='TblStart'||name==='ΔTbl') {
    if(name==='ΔTbl'&&value.isZero())throw new CalcError('INCREMENT',0)
    return {...graph,table:{...graph.table,[name==='TblStart'?'start':'step']:amount}}
  }
  if(name==='XFact'||name==='YFact') {
    if(value.lte(0))throw new CalcError('DOMAIN',0)
    return {...graph,factors:name==='XFact'?[amount,graph.factors[1]]:[graph.factors[0],amount]}
  }
  if(/^[uvw]\(nMin\)$/u.test(name)) {
    const row='uvw'.indexOf(name[0])*2+1
    return {...graph,equations:{...graph.equations,SEQ:graph.equations.SEQ.map((equation,i)=>
      i===row?{...equation,tokens:numericTokens(amount)}:equation)}}
  }
  const zoom=name.startsWith('Z'),key=zoom?name.slice(1):name,mode=modeFor(key,modes)
  if(!mode)throw new CalcError('VARIABLE',0)
  if((key.endsWith('step')||key==='PlotStep')&&value.lte(0)||
    (key==='Xres'&&(!value.isInteger()||value.lt(1)||value.gt(8))))throw new CalcError('DOMAIN',0)
  const group=zoom?'zoomMemory':'windows',window=graph[group][mode]??standardWindow(mode,modes.angle)
  return {...graph,[group]:{...graph[group],[mode]:{...window,[key]:amount}}}
}
