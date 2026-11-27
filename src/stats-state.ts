import { shadeKind } from './distributions'
import { isSavedNumber } from './numbers'
import { calcItems, testItems } from './stat-catalog'
import type { Slice } from './state-store'
import { record } from './state-values'
import { validStructures } from './templates'
import { isListName, isToken } from './tokens'

export const baseLists = ['L1','L2','L3','L4','L5','L6'] as const
export const plotTypes = ['Scatter','xyLine','Histogram','Modified box','Box','Normal probability'] as const
export const marks = ['Square','Cross','Dot'] as const

export interface StatPlot {
  enabled: boolean
  type: typeof plotTypes[number]
  x: string
  y: string
  frequency: string
  axis: 'X' | 'Y'
  mark: typeof marks[number]
  color: number
}

export const statPanels = ['menu','edit','plotMenu','plot','form','result','fit','names'] as const
export interface StatView {
  panel: typeof statPanels[number]
  tab: number
  row: number
  column: number
  cursor: number
  draft: string[] | null
  command: string
  fields: string[][]
}
export interface StatResult {
  title: string
  values: [string,string][]
}

export interface StatsState {
  lists: Record<string,string[]>
  columns: string[]
  plots: [StatPlot,StatPlot,StatPlot]
  result: StatResult | null
  view: StatView
  shade?: { function: string; arguments: string[]; second?:[string,string]; area?:string }
}

export const statView = (panel: StatView['panel'], changes: Partial<StatView> = {}): StatView => ({
  panel,tab:0,row:0,column:0,cursor:0,draft:null,command:'',fields:[],...changes,
})
const initialPlot = (color:number): StatPlot => ({
  enabled:false,type:'Scatter',x:'L1',y:'L2',frequency:'1',axis:'X',mark:'Square',color,
})
const commands:readonly string[]=[...calcItems,...testItems]
export const initialStats = (): StatsState => ({
  lists:Object.fromEntries(baseLists.map(name=>[name,[]])), columns:[...baseLists],
  plots:[initialPlot(0),initialPlot(1),initialPlot(2)], view:statView('menu'), result:null,
})

function readArray<T>(data: unknown, read:(value:unknown)=>T, limit:number): T[] {
  if (!Array.isArray(data) || data.length>limit) throw new Error('Invalid saved statistics array.')
  return data.map(read)
}
function choice<T extends string>(data: unknown, options:readonly T[]): T {
  if (!options.includes(data as T)) throw new Error('Invalid saved statistics option.')
  return data as T
}
function index(data:unknown, max:number, min=0): number {
  if (typeof data!=='number'||!Number.isInteger(data)||data<min||data>max) throw new Error('Invalid saved statistics position.')
  return data
}
function string(data:unknown): string {
  if (typeof data!=='string') throw new Error('Invalid saved statistics text.')
  return data
}
function listName(data:unknown): string {
  const name=string(data)
  if (!isListName(name)) throw new Error('Invalid saved list name.')
  return name
}
function realText(data:unknown): string {
  if (!isSavedNumber(data)||data.includes(';')||data.startsWith('[')) throw new Error('Invalid saved list value.')
  return data
}
function scalarText(data:unknown):string {
  if(!isSavedNumber(data)||data.startsWith('['))throw new Error('Invalid saved list value.')
  return data
}
function tokens(data:unknown): string[] {
  const output=readArray(data, value=>{
    if (!isToken(value)) throw new Error('Invalid saved statistics entry.')
    return value
  },10000)
  if (!validStructures(output)) throw new Error('Invalid saved statistics expression.')
  return output
}

export const statsSlice: Slice<StatsState> = {
  initial:initialStats,
  read(raw) {
    const data=record(raw)
    const lists=Object.fromEntries(Object.entries(record(data.lists)).map(([name,values])=>[
      listName(name),readArray(values,scalarText,999),
    ]))
    if (baseLists.some(name=>!Object.hasOwn(lists,name))) throw new Error('Missing saved built-in list.')
    const columns=readArray(data.columns,listName,999)
    if (columns.some(name=>!Object.hasOwn(lists,name))||new Set(columns).size!==columns.length) throw new Error('Invalid saved list editor.')
    const plots=readArray(data.plots,value=>{
      const plot=record(value)
      if (typeof plot.enabled!=='boolean') throw new Error('Invalid saved stat plot.')
      return {enabled:plot.enabled,type:choice(plot.type,plotTypes),x:listName(plot.x),y:listName(plot.y),
        frequency:plot.frequency==='1'?'1':listName(plot.frequency),axis:choice(plot.axis,['X','Y']),
        mark:choice(plot.mark,marks),color:index(plot.color,6)} satisfies StatPlot
    },3)
    if (plots.length!==3) throw new Error('Missing saved stat plot.')
    const view=record(data.view)
    const panel=choice(view.panel,statPanels), command=string(view.command)
    const fields=readArray(view.fields,tokens,35),draft=view.draft===null?null:tokens(view.draft)
    if((panel==='form'||panel==='result')&&!commands.includes(command))throw new Error('Unknown saved statistics command.')
    const column=index(view.column,panel==='edit'?columns.length:panel==='plot'||panel==='fit'?2:0)
    const row=index(view.row,panel==='plot'?5:panel==='plotMenu'?4:999,panel==='edit'?-1:0)
    if(panel==='fit') {
      const expected=command==='Select'?[2,3]:command==='Manual-Fit'||command==='QuickPlot & Fit-EQ'?[6]:[]
      if(!expected.includes(fields.length))throw new Error('Invalid saved statistical plot editor.')
      if(command==='Select') {
        fields.slice(0,2).forEach(value=>listName(value.join('')))
      } else if(!commands.includes(fields[0].join(''))||fields[2].length===0||fields[3].length===0) {
        throw new Error('Invalid saved regression points.')
      }
    }
    const result=data.result===null?null:record(data.result)
    const shade=data.shade===undefined?undefined:record(data.shade)
    let drawing:StatsState['shade']
    if(shade) {
      const name=string(shade.function), kind=shadeKind(name)
      const args=readArray(shade.arguments,realText,5)
      const min=kind==='normal'?2:kind==='f'?4:3
      if(!kind||args.length<min)throw new Error('Invalid saved distribution drawing.')
      const second=shade.second===undefined?undefined:readArray(shade.second,realText,2)
      if(second&&second.length!==2)throw new Error('Invalid saved shading bounds.')
      drawing={function:name,arguments:args,...(second?{second:[second[0],second[1]]}:{}),
        ...(shade.area===undefined?{}:{area:realText(shade.area)})}
    }
    return {
      lists,columns,plots:[plots[0],plots[1],plots[2]],
      view:{panel,tab:index(view.tab,2),row,column,cursor:index(view.cursor,draft?.length??10000),draft,command,fields},
      result:result===null?null:{title:string(result.title),values:readArray(result.values,value=>{
        const pair=readArray(value,string,2)
        if (pair.length!==2) throw new Error('Invalid saved statistics result.')
        return [pair[0],realText(pair[1])]
      },100)},
      ...(drawing?{shade:drawing}:{}),
    }
  },
}
