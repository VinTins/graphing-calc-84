import { isProgramName,isStringName,stringLimit } from './program-commands'
import { graphModes,graphSlice,type GraphMode,type GraphState } from './graph-state'
import { initialFinance,readFinance,type FinanceState } from './finance'
import { readGraphics,readRun,type ProgramGraphic,type ProgramRun } from './program-runtime-state'
import type { Slice } from './state-store'
import { record } from './state-values'
import { validStructures } from './templates'
import { isToken } from './tokens'
import { isArchivable } from './archive'

export const MAX_PROGRAM_LINES=10000
export const MAX_PROGRAM_TOKENS=2000

export interface ProgramEditor {name:string;line:number;cursor:number;insert:boolean}
export type ProgramView=
  | {kind:'menu';tab:number;selected:number}
  | {kind:'name';draft:string;previous?:string}
  | {kind:'edit'}
  | {kind:'commands';menu:'prgm'|'draw'|'tools';tab:number;selected:number}
  | {kind:'delete';name:string;confirmed:boolean}
  | {kind:'run'}

export interface ProgramState {
  programs:Record<string,string[][]>
  strings:Record<string,string>
  stringAns?:string
  editor:ProgramEditor|null
  view:ProgramView
  run:ProgramRun|null
  pictures:Record<string,ProgramGraphic[]>
  drawing:ProgramGraphic[]
  graphDatabases:Record<string,{graph:GraphState;mode:GraphMode}>
  textColor:number
  background:string|null
  finance:FinanceState
  archived:string[]
}

export const initialDrawing=()=>({drawing:[],graphDatabases:{},textColor:0,background:null})
export const initialPrograms=():ProgramState=>({programs:{},strings:{},editor:null,view:{kind:'menu',tab:0,selected:0},
  run:null,pictures:{},finance:initialFinance(),archived:[],...initialDrawing()})

export function programIndex(value:unknown,min:number,max:number):number {
  if(typeof value!=='number'||!Number.isInteger(value)||value<min||value>max)throw new Error('Invalid saved program position.')
  return value
}

export function programTokens(value:unknown):string[] {
  if(!Array.isArray(value)||value.length>MAX_PROGRAM_TOKENS||!value.every(isToken)||!validStructures(value))
    throw new Error('Invalid saved program tokens.')
  return [...value]
}

export const programSlice:Slice<ProgramState>={
  initial:initialPrograms,
  read(value) {
    const raw=record(value)
    const programs=Object.fromEntries(Object.entries(record(raw.programs)).map(([name,body])=>{
      if(!isProgramName(name)||!Array.isArray(body)||!body.length||body.length>MAX_PROGRAM_LINES)
        throw new Error('Invalid saved program.')
      return [name,body.map(programTokens)]
    }))
    const strings=Object.fromEntries(Object.entries(record(raw.strings)).map(([name,text])=>{
      if(!isStringName(name)||typeof text!=='string'||text.length>stringLimit)throw new Error('Invalid saved string.')
      return [name,text]
    }))
    let editor:ProgramEditor|null=null
    if(raw.editor!==null) {
      const e=record(raw.editor)
      if(!isProgramName(e.name)||!Object.hasOwn(programs,e.name)||typeof e.insert!=='boolean')throw new Error('Invalid saved program editor.')
      const line=programIndex(e.line,0,programs[e.name].length-1)
      editor={name:e.name,line,cursor:programIndex(e.cursor,0,programs[e.name][line].length),insert:e.insert}
    }
    const view=readView(raw.view,programs,editor)
    const run=readRun(raw.run,programs,programTokens)
    if(view.kind==='run'&&!run)throw new Error('Missing saved program run.')
    const pictures=Object.fromEntries(Object.entries(record(raw.pictures)).map(([name,graphics])=>{
      if(!/^\d$/u.test(name))throw new Error('Invalid saved program picture.')
      return [name,readGraphics(graphics)]
    }))
    const stringAns=raw.stringAns
    if(stringAns!==undefined&&(typeof stringAns!=='string'||stringAns.length>stringLimit))throw new Error('Invalid saved string answer.')
    const background=raw.background
    if(background!==null&&(typeof background!=='string'||!/^\d$/u.test(background)))throw new Error('Invalid saved graph background.')
    const graphDatabases=Object.fromEntries(Object.entries(record(raw.graphDatabases)).map(([key,entry])=>{
      const item=record(entry),mode=item.mode as GraphMode
      if(!/^\d$/u.test(key)||!graphModes.includes(mode))throw new Error('Invalid saved graph database.')
      return [key,{mode,graph:graphSlice.read(item.graph)}]
    }))
    const archived=raw.archived
    if(!Array.isArray(archived)||!archived.every(isArchivable)||new Set(archived).size!==archived.length)throw new Error('Invalid archived variable list.')
    return {programs,strings,editor,view,run,pictures,drawing:readGraphics(raw.drawing),graphDatabases,archived:[...archived],
      textColor:programIndex(raw.textColor,0,14),background,finance:readFinance(raw.finance),...(stringAns!==undefined?{stringAns}:{})}
  },
}

function readView(value:unknown,programs:ProgramState['programs'],editor:ProgramEditor|null):ProgramView {
  const view=record(value)
  if(view.kind==='menu')return {kind:'menu',tab:programIndex(view.tab,0,2),selected:programIndex(view.selected,0,Math.max(0,Object.keys(programs).length-1))}
  if(view.kind==='name') {
    if(typeof view.draft!=='string'||(view.draft!==''&&!isProgramName(view.draft)))throw new Error('Invalid saved program name.')
    if(view.previous!==undefined&&(!isProgramName(view.previous)||!Object.hasOwn(programs,view.previous)))throw new Error('Invalid saved rename.')
    return {kind:'name',draft:view.draft,...(view.previous?{previous:view.previous}:{})}
  }
  if(view.kind==='edit'&&editor)return {kind:'edit'}
  if(view.kind==='run')return {kind:'run'}
  if(view.kind==='commands'&&editor&&(view.menu==='prgm'||view.menu==='draw'||view.menu==='tools')) {
    return {kind:'commands',menu:view.menu,tab:programIndex(view.tab,0,view.menu==='prgm'?3:view.menu==='draw'?2:0),
      selected:programIndex(view.selected,0,Math.max(30,Object.keys(programs).length))}
  }
  if(view.kind==='delete'&&isProgramName(view.name)&&Object.hasOwn(programs,view.name)&&typeof view.confirmed==='boolean')
    return {kind:'delete',name:view.name,confirmed:view.confirmed}
  throw new Error('Invalid saved program screen.')
}
