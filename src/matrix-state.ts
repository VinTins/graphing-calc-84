import { isMatrixName, type MatrixName } from './matrix-catalog'
import { matrixStrings, readMatrix, type SavedMatrix } from './numbers'
import type { Slice } from './state-store'
import { record } from './state-values'
import { validStructures } from './templates'
import { isToken } from './tokens'

export type MatrixValues=Partial<Record<MatrixName,SavedMatrix>>
interface GridCursor {
  row:number
  column:number
  draft:string[]|null
  cursor:number
}
export type MatrixView=GridCursor&(
  | {kind:'named'; name:MatrixName; stage:'rows'|'columns'|'cells'; fromStats?:boolean}
  | {kind:'quick'; origin:'home'|'graph'; stage:'rows'|'columns'|'confirm'|'cells'; height:number; width:number; cells:string[][][]}
)
export interface MatrixState {values:MatrixValues;view:MatrixView|null}
export const initialMatrices=():MatrixState=>({values:{},view:null})
export const emptyGrid=():GridCursor=>({row:0,column:0,draft:null,cursor:0})

function index(value:unknown,min:number,max:number):number {
  if(typeof value!=='number'||!Number.isInteger(value)||value<min||value>max)throw new Error('Invalid saved matrix position.')
  return value
}

function tokenList(value:unknown):string[] {
  if(!Array.isArray(value)||!value.every(isToken)||!validStructures(value))throw new Error('Invalid saved matrix input.')
  return [...value]
}

export const matrixSlice:Slice<MatrixState>={
  initial:initialMatrices,
  read(raw) {
    const data=record(raw)
    const values:MatrixValues={}
    for(const [name,rows] of Object.entries(record(data.values))) {
      if(!isMatrixName(name))throw new Error('Invalid saved matrix name.')
      values[name]=matrixStrings(readMatrix(rows))
    }
    if(data.view===null)return {values,view:null}
    const view=record(data.view)
    const draft=view.draft===null?null:tokenList(view.draft)
    const cursor=index(view.cursor,0,draft?.length??0)
    const stage=view.stage
    if(view.kind==='named'&&isMatrixName(view.name)&&(stage==='rows'||stage==='columns'||stage==='cells')) {
      const rows=values[view.name]??[['0']]
      return {values,view:{kind:'named',name:view.name,stage,cursor,draft,
        ...(view.fromStats===true?{fromStats:true}:{}),
        row:index(view.row,0,rows.length-1),column:index(view.column,0,rows[0].length-1)}}
    }
    if(view.kind==='quick'&&(view.origin==='home'||view.origin==='graph')&&(stage==='rows'||stage==='columns'||stage==='confirm'||stage==='cells')) {
      const height=index(view.height,1,6),width=index(view.width,1,6)
      if(!Array.isArray(view.cells))throw new Error('Invalid saved matrix template.')
      let cells:string[][][]=[]
      if(stage==='cells') {
        if(view.cells.length!==height)throw new Error('Invalid saved matrix template height.')
        cells=view.cells.map(row=>{
          if(!Array.isArray(row)||row.length!==width)throw new Error('Invalid saved matrix template width.')
          return row.map(tokenList)
        })
      }
      return {values,view:{kind:'quick',origin:view.origin,stage,height,width,cells,cursor,draft,
        row:index(view.row,0,height-1),column:index(view.column,0,width-1)}}
    }
    throw new Error('Invalid saved matrix editor.')
  },
}

export function matrixLiteral<T>(rows:readonly (readonly T[])[],tokens:(value:T)=>string[]):string[] {
  return ['[',...rows.flatMap(row=>['[',...row.flatMap((cell,i)=>i?[',',...tokens(cell)]:tokens(cell)),']']),']']
}

export const matrixDimensions=(values:MatrixValues,name:MatrixName):[number,number]=>{
  const rows=values[name]
  return rows?[rows.length,rows[0].length]:[1,1]
}
