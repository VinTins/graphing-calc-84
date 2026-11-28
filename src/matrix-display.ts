import { formatAnswer } from './format'
import { matrixDimensions, type MatrixState } from './matrix-state'
import type { Modes } from './modes'
import { inputText } from './tokens'
import { drawCaretBar, drawSelection, screenPalette, setScreenFont } from './screen-theme'

export function paintMatrix(ctx:CanvasRenderingContext2D,state:MatrixState,modes:Modes):void {
  const view=state.view
  if(!view)return
  const palette = screenPalette(ctx)
  const highlight=(x:number,y:number,w:number)=>drawSelection(ctx,x,y,w,19)
  const label=(text:string,x:number,y:number,size=14,color=palette.text,max=289)=>{
    ctx.fillStyle=color;setScreenFont(ctx,size);ctx.fillText(text,x,y,max)
  }
  const [height,width]=view.kind==='named'?matrixDimensions(state.values,view.name):[view.height,view.width]
  label(view.kind==='named'?'MATRIX '+view.name:'MTRX',15,22,13,palette.result)
  if(view.kind==='quick'&&view.stage!=='cells') {
    if(view.stage==='rows')highlight(12,48,294)
    if(view.stage==='columns')highlight(12,78,294)
    if(view.stage==='confirm')highlight(12,108,294)
    label('Rows',15,63);label(String(height),154,63,14,palette.result)
    label('Columns',15,93);label(String(width),154,93,14,palette.result)
    label('OK',15,123)
    return
  }
  if(view.stage==='rows')highlight(238,8,26)
  if(view.stage==='columns')highlight(277,8,26)
  const shown=view.draft?.length?inputText(view.draft):undefined
  label(view.stage==='rows'&&shown?shown:String(height),240,22,13,palette.result,22)
  label('×',268,22,13,palette.muted)
  label(view.stage==='columns'&&shown?shown:String(width),281,22,13,palette.result,22)
  ctx.fillStyle=palette.rule;ctx.fillRect(15,31,290,1)
  const firstRow=Math.max(0,view.row-6),firstColumn=Math.max(0,view.column-2)
  const columns=Math.min(3,width-firstColumn),columnWidth=Math.min(94,268/columns)
  const cell=(row:number,column:number)=>view.kind==='named'
    ?formatAnswer(state.values[view.name]?.[row]?.[column]??'0',modes):inputText(view.cells[row]?.[column]??['0'])
  for(let r=firstRow;r<Math.min(height,firstRow+7);r++) {
    const y=56+(r-firstRow)*20
    label('['+(firstColumn?'…':''),15,y,13,palette.muted)
    for(let c=firstColumn;c<firstColumn+columns;c++) {
      const x=35+(c-firstColumn)*columnWidth
      if(view.stage==='cells'&&view.row===r&&view.column===c)highlight(x-3,y-14,columnWidth-3)
      label(cell(r,c),x,y,13,palette.text,columnWidth-7)
    }
    label(firstColumn+columns<width?'…]':']',291,y,13,palette.muted,14)
  }
  if(view.stage==='cells') {
    const prefix=String(view.row+1)+','+(view.column+1)+' = '
    label(prefix+(shown??cell(view.row,view.column)),15,212,14,palette.result)
    if(view.draft)drawCaretBar(ctx,Math.min(295,15+ctx.measureText(prefix+inputText(view.draft.slice(0,view.cursor))).width),212,14)
  } else label(view.stage==='rows'?'Rows':'Columns',15,212,13,palette.result)
}
