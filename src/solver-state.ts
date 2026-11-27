import type { Modes } from './modes'
import { D, isSavedNumber } from './numbers'
import type { Slice } from './state-store'
import { record } from './state-values'
import { validStructures } from './templates'
import { isToken, isVariable } from './tokens'

export interface SolverState {
  entry:Modes['entry']
  stage:'equation'|'variables'
  sides:[string[],string[]]
  row:number
  cursor:number
  draft:string[]|null
  bounds:[string,string]
  result?:{variable:string;value:string;residual:string}
}

export const initialSolver=():SolverState=>({entry:'MATHPRINT',stage:'equation',sides:[[],[]],row:0,cursor:0,draft:null,bounds:['-1e+99','1e+99']})

export function solverVariables(state:SolverState):string[] {
  return [...new Set(state.sides.flat().filter(isVariable))].sort()
}

function text(value:unknown):string {
  if(!isSavedNumber(value)||value.includes(';')||value.startsWith('['))throw new Error('Invalid saved Solver number.')
  return value
}
function tokens(value:unknown):string[] {
  if(!Array.isArray(value)||!value.every(isToken)||!validStructures(value))throw new Error('Invalid saved Solver input.')
  return [...value]
}
function index(value:unknown,max:number):number {
  if(typeof value!=='number'||!Number.isInteger(value)||value<0||value>max)throw new Error('Invalid saved Solver position.')
  return value
}

export const solverSlice:Slice<SolverState>={
  initial:initialSolver,
  read(raw) {
    const data=record(raw)
    if((data.entry!=='CLASSIC'&&data.entry!=='MATHPRINT')||(data.stage!=='equation'&&data.stage!=='variables')||
      !Array.isArray(data.sides)||data.sides.length!==2||!Array.isArray(data.bounds)||data.bounds.length!==2)throw new Error('Invalid saved Solver.')
    const result:SolverState={entry:data.entry,stage:data.stage,sides:[tokens(data.sides[0]),tokens(data.sides[1])],
      bounds:[text(data.bounds[0]),text(data.bounds[1])],row:0,cursor:0,draft:data.draft===null?null:tokens(data.draft)}
    const variables=solverVariables(result)
    if((result.entry==='CLASSIC'&&result.sides[0].join('')!=='0')||new D(result.bounds[0]).gte(result.bounds[1]))
      throw new Error('Invalid saved Solver settings.')
    if(result.stage==='variables'&&(!variables.length||result.sides.some(side=>!side.length)))throw new Error('Invalid saved equation.')
    result.row=index(data.row,result.stage==='variables'?variables.length:2)
    result.cursor=index(data.cursor,result.stage==='equation'?(result.sides[result.row]?.length??0):(result.draft?.length??0))
    if(data.result!==undefined) {
      const saved=record(data.result)
      if(typeof saved.variable!=='string'||!variables.includes(saved.variable))throw new Error('Invalid saved Solver result.')
      result.result={variable:saved.variable,value:text(saved.value),residual:text(saved.residual)}
    }
    return result
  },
}
