import type { WorkingState } from './basic-expression'
import { isMatrixName } from './matrix-catalog'
import { isProgramCall,isStringName } from './program-commands'
import { isListName,isVariable } from './tokens'

export function isArchivable(name:unknown):name is string {
  return typeof name==='string'&&(isVariable(name)||isListName(name)||isMatrixName(name)||isStringName(name)||isProgramCall(name))
}

export function archivedValues(state:WorkingState):Pick<WorkingState,'memory'|'stats'|'matrix'|'program'> {
  const {program}=state,v=(name:string)=>program.archived.includes(name)
  const pick=<T>(values:Readonly<Record<string,T>>,filter:(key:string)=>boolean=v)=>
    Object.fromEntries(Object.entries(values).filter(([key])=>filter(key)))
  return {
    memory:{...state.memory,variables:pick(state.memory.variables)},
    stats:{...state.stats,lists:pick(state.stats.lists)},
    matrix:{...state.matrix,values:pick(state.matrix.values)},
    program:{...program,programs:pick(program.programs,name=>v('prgm:'+name)),strings:pick(program.strings)},
  }
}

export function hasArchiveValue(name:string,state:WorkingState):boolean {
  if(isProgramCall(name))return Object.hasOwn(state.program.programs,name.slice(5))
  if(isVariable(name))return Object.hasOwn(state.memory.variables,name)
  if(isListName(name))return Object.hasOwn(state.stats.lists,name)
  if(isMatrixName(name))return Object.hasOwn(state.matrix.values,name)
  return Object.hasOwn(state.program.strings,name)
}
