import { isMatrixName } from './matrix-catalog'
import { isSavedNumber } from './numbers'
import { isProgramName,isStringName } from './program-commands'
import { record } from './state-values'
import { isListName,isVariable } from './tokens'

export const homeRows=10,homeColumns=26
export const maxFrames=32,maxGraphics=512
export const emptyOutput=():string[]=>Array.from({length:homeRows},()=> '')
export const inputTarget=(token:string|undefined):boolean=>isVariable(token)||isListName(token)||isMatrixName(token)||isStringName(token)

export interface LoopState {variable:string;end:string;step:string}
export interface ProgramFrame {name:string;pc:number;loops:Record<number,LoopState>}
export interface ProgramGraphic {
  type:'line'|'circle'|'point'|'path'|'text'
  space:'graph'|'pixel'
  points:[string,string][]
  color:number
  mark?:1|2|3
  radius?:string
  label?:string
  fill?:boolean
}
export type Suspension=
  | {kind:'pause'}
  | {kind:'wait';until:number}
  | {kind:'input';targets:string[];label:string;draft:string[];cursor:number}
  | {kind:'menu';title:string;options:{title:string;label:string}[];selected:number}
  | {kind:'graphInput';x:string;y:string}
export interface ProgramRun {
  frames:ProgramFrame[]
  status:'running'|'done'|'stopped'
  pending:Suspension|null
  lines:string[]
  row:number
  graphics:ProgramGraphic[]
  surface:'home'|'graph'|'table'
  executed:number
}

export function newRun(name:string):ProgramRun {
  return {frames:[{name,pc:0,loops:{}}],status:'running',pending:null,lines:emptyOutput(),row:0,graphics:[],surface:'home',executed:0}
}

function enumOf<T extends string>(value:unknown,choices:readonly T[]):T {
  if(!choices.includes(value as T))throw new Error('Invalid saved program run.');return value as T
}
function integer(value:unknown,min:number,max:number):number {
  if(typeof value!=='number'||!Number.isSafeInteger(value)||value<min||value>max)throw new Error('Invalid saved program run position.')
  return value
}
function text(value:unknown,max:number):string {
  if(typeof value!=='string'||value.length>max)throw new Error('Invalid saved program text.')
  return value
}
function number(value:unknown):string {
  if(!isSavedNumber(value)||value.includes(';')||value.startsWith('['))throw new Error('Invalid saved program number.')
  return value
}
function array<T>(value:unknown,read:(value:unknown)=>T,max:number):T[] {
  if(!Array.isArray(value)||value.length>max)throw new Error('Invalid saved program run list.')
  return value.map(read)
}

export function readGraphics(value:unknown):ProgramGraphic[] {
  return array(value,item=>{
    const raw=record(item)
    const points=array(raw.points,point=>{
      const xy=array(point,number,2)
      if(xy.length!==2)throw new Error('Invalid saved drawing point.')
      return [xy[0],xy[1]] as [string,string]
    },260)
    const result:ProgramGraphic={type:enumOf(raw.type,['line','circle','point','path','text']),
      space:enumOf(raw.space,['graph','pixel']),points,color:integer(raw.color,0,14)}
    const count=result.type==='line'?2:1
    if(result.type==='path'?points.length<2:points.length!==count)throw new Error('Invalid saved drawing.')
    if(raw.mark!==undefined)result.mark=integer(raw.mark,1,3) as 1|2|3
    if(result.type==='text')result.label=text(raw.label,999)
    if(result.type==='circle')result.radius=number(raw.radius)
    if(raw.fill===true)result.fill=true
    return result
  },maxGraphics)
}

export function readRun(value:unknown,programs:Record<string,string[][]>,tokens:(value:unknown)=>string[]):ProgramRun|null {
  if(value===null)return null
  const raw=record(value)
  const status=enumOf(raw.status,['running','done','stopped'])
  const lines=array(raw.lines,line=>text(line,homeColumns),homeRows)
  const frames=array(raw.frames,frame=>{
    const item=record(frame), name=item.name
    if(!isProgramName(name)||!Object.hasOwn(programs,name))throw new Error('Invalid saved running program.')
    const loops:Record<number,LoopState>={}
    for(const [key,val] of Object.entries(record(item.loops))) {
      if(!/^\d{1,8}$/u.test(key))throw new Error('Invalid saved loop position.')
      const loop=record(val)
      if(!isVariable(loop.variable as string|undefined))throw new Error('Invalid saved loop variable.')
      loops[Number(key)]={variable:loop.variable as string,end:number(loop.end),step:number(loop.step)}
    }
    return {name,pc:integer(item.pc,0,20000000),loops}
  },maxFrames)
  if(lines.length!==homeRows||(status==='running'&&!frames.length))throw new Error('Invalid saved program execution.')
  const pending=readSuspension(raw.pending,tokens)
  if(status!=='running'&&pending)throw new Error('Invalid saved program suspension.')
  return {status,frames,pending,lines,row:integer(raw.row,0,homeRows),graphics:readGraphics(raw.graphics),
    surface:enumOf(raw.surface,['home','graph','table']),executed:integer(raw.executed,0,2_000_000)}
}

function readSuspension(value:unknown,tokens:(value:unknown)=>string[]):Suspension|null {
  if(value===null)return null
  const raw=record(value)
  if(raw.kind==='pause')return {kind:'pause'}
  if(raw.kind==='wait')return {kind:'wait',until:integer(raw.until,0,Number.MAX_SAFE_INTEGER)}
  if(raw.kind==='input') {
    const draft=tokens(raw.draft)
    const targets=array(raw.targets,item=>{
      if(typeof item!=='string'||!inputTarget(item))throw new Error('Invalid saved input variable.')
      return item
    },99)
    if(!targets.length)throw new Error('Missing saved input variable.')
    return {kind:'input',targets,label:text(raw.label,999),draft,cursor:integer(raw.cursor,0,draft.length)}
  }
  if(raw.kind==='menu') {
    const options=array(raw.options,item=>{
      const option=record(item)
      return {title:text(option.title,999),label:text(option.label,2)}
    },9)
    if(!options.length)throw new Error('Invalid saved program menu.')
    return {kind:'menu',title:text(raw.title,999),options,selected:integer(raw.selected,0,options.length-1)}
  }
  if(raw.kind==='graphInput')return {kind:'graphInput',x:number(raw.x),y:number(raw.y)}
  throw new Error('Invalid saved program prompt.')
}
