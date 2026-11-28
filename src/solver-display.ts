import type { MemoryState } from './calculator-state'
import { formatAnswer } from './format'
import { expressionRows } from './mathprint-layout'
import type { Modes } from './modes'
import { solverVariables, type SolverState } from './solver-state'
import { inputText } from './tokens'
import { drawCaretBar, drawSelection, screenPalette, setScreenFont } from './screen-theme'

export function paintSolver(ctx:CanvasRenderingContext2D,state:SolverState,memory:MemoryState,modes:Modes,
  measure:(text:string,size:number)=>number):void {
  const {text:ink, result:accent, muted, rule} = screenPalette(ctx)
  const text=(value:string,x:number,y:number,size=14,color=ink,max=287)=>{
    setScreenFont(ctx,size);ctx.fillStyle=color;ctx.fillText(value,x,y,max)
  }
  const selected=(y:number,height:number)=>drawSelection(ctx,12,y,297,height)
  const classic=state.entry==='CLASSIC'
  text('NUMERIC SOLVER',15,21,13,accent)
  ctx.fillStyle=rule;ctx.fillRect(15,31,290,1)
  if(state.stage==='equation') {
    for(const row of classic?[1]:[0,1]) {
      const y=50+(classic?0:row)*73, active=state.row===row
      if(active)selected(y-10,66)
      text(classic?'0=':'E'+(row+1)+'=',15,y+9,14,accent)
      const tokens=state.sides[row],boxes=expressionRows(tokens,active?state.cursor:undefined,measure,247,!classic,15)
      ctx.save();ctx.beginPath();ctx.rect(53,y-8,248,65);ctx.clip()
      let baseline=y+11
      for(const box of boxes) {
        ctx.fillStyle=ink
        const x=53-(box.caret?Math.max(0,box.caret.x-240):0)
        box.draw(ctx,x,baseline)
        if(active&&box.caret) {
          const caret=box.caret
          drawCaretBar(ctx,x+caret.x,baseline+caret.y,caret.size)
        }
        baseline+=Math.max(18,box.below+box.above+3)
      }
      ctx.restore()
    }
    if(state.row===2)selected(212,21)
    text('OK',274,227,14,accent)
    return
  }
  const variables=solverVariables(state)
  const rows=[...variables.map(name=>[name,formatAnswer(memory.variables[name]??'0',modes)]),
    ['bound','{'+state.bounds.map(value=>formatAnswer(value,modes)).join(',')+'}']]
  const first=Math.max(0,state.row-6)
  rows.slice(first,first+7).forEach(([name,value],index)=>{
    const active=state.row===first+index,y=54+index*22
    if(active)selected(y-15,20)
    if(name===state.result?.variable)text('■',15,y,10,accent)
    text(name+'=',28,y,14,ink,60)
    text(active&&state.draft?inputText(state.draft):value,93,y,15,accent,210)
  })
  if(state.result)text((classic?'left-rt':'E1−E2')+'='+formatAnswer(state.result.residual,modes),15,217,13,accent)
  text('SOLVE',250,233,12,muted)
}
