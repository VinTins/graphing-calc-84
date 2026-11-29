import { menuLabel } from './menus'
import { plotHeight,plotWidth } from './graph-math'
import type { GraphFormat, WindowValues } from './graph-state'
import type { Modes } from './modes'
import { commandTabs, programCommandItems, programMenuItems, programTabs } from './program-controller'
import { pixelHeight,pixelWidth,programColors } from './program-draw'
import type { ProgramGraphic,ProgramRun } from './program-runtime-state'
import type { ProgramState } from './program-state'
import { inputText } from './tokens'
import { contrastRatio, drawCaretBar, drawScreenTabs, drawSelection, graphPaper, modernScreen, screenPalette, setScreenFont } from './screen-theme'

export function paintProgram(ctx:CanvasRenderingContext2D,state:ProgramState):void {
  const {text:ink, result:accent, muted, rule:divider} = screenPalette(ctx)
  const text=(value:string,x:number,y:number,size=14,color=ink,max?:number)=>{
    setScreenFont(ctx,size)
    ctx.fillStyle=color
    if(max===undefined)ctx.fillText(value,x,y)
    else ctx.fillText(value,x,y,max)
  }
  const highlight=(x:number,y:number,w:number)=>drawSelection(ctx,x,y,w,19)
  const rule=()=>{ctx.fillStyle=divider;ctx.fillRect(15,31,290,1)}
  const options=(items:readonly string[],selected:number)=>{
    const first=Math.max(0,selected-8)
    items.slice(first,first+9).forEach((item,i)=>{
      const y=53+i*21
      if(first+i===selected)highlight(11,y-15,298)
      text(menuLabel(first+i)+':'+inputText([item]).trimEnd(),15,y,14,ink,290)
    })
  }
  const tabs=(labels:readonly string[],selected:number)=>{
    drawScreenTabs(ctx,labels,selected)
    rule()
  }
  const {view}=state
  if(view.kind==='menu') {
    tabs(programTabs,view.tab)
    const items=programMenuItems(state,view.tab)
    if(items.length)options(items,view.selected)
    else text('No saved programs',15,54,14,muted)
  } else if(view.kind==='commands') {
    tabs(commandTabs[view.menu],view.tab)
    options(programCommandItems(state,view.menu,view.tab),view.selected)
  } else if(view.kind==='name') {
    text(view.previous?'RENAME PROGRAM':'NEW PROGRAM',15,21,12,accent);rule()
    const name='Name='+view.draft
    text(name,15,62,16)
    drawCaretBar(ctx,15+ctx.measureText(name).width,62,16)
  } else if(view.kind==='delete') {
    text('Delete '+view.name+'?',15,21,12,accent);rule()
    options(['Cancel','Delete'],view.confirmed?1:0)
  } else if(view.kind==='run'&&state.run) {
    const {run}=state,pending=run.pending
    text(pending?.kind==='menu'?pending.title:'PROGRAM',15,21,13,accent,290);rule()
    if(pending?.kind==='menu')options(pending.options.map(option=>option.title),pending.selected)
    else {
      run.lines.forEach((line,i)=>text(line,15,49+i*16,14,ink,290))
      if(pending?.kind==='input') {
        setScreenFont(ctx,14)
        const before=pending.label+inputText(pending.draft.slice(0,pending.cursor))
        const tail=inputText(pending.draft.slice(pending.cursor))
        const cursor=ctx.measureText(before).width,offset=Math.max(0,cursor-274)
        ctx.save();ctx.beginPath();ctx.rect(15,205,290,22);ctx.clip()
        text(before+tail,15-offset,222)
        drawCaretBar(ctx,15+cursor-offset,222,14);ctx.restore()
      } else text(runtimeStatus(run),15,231,12,muted)
    }
  } else if(view.kind==='edit'&&state.editor) {
    const {name,line,cursor}=state.editor,body=state.programs[name]
    text('PROGRAM:'+name,15,21,13,accent)
    text(String(line+1)+'/'+body.length,239,21,11,muted,65)
    rule()
    const start=Math.max(0,line-7)
    for(let i=start;i<Math.min(start+8,body.length);i++) {
      const y=53+(i-start)*21,tokens=body[i]
      if(i===line)highlight(11,y-15,298)
      text(':',15,y,15,accent)
      ctx.save();ctx.beginPath();ctx.rect(27,y-15,278,20);ctx.clip()
      setScreenFont(ctx,14)
      const cursorX=i===line?ctx.measureText(inputText(tokens.slice(0,cursor))).width:0
      const offset=Math.max(0,cursorX-258)
      text(inputText(tokens),27-offset,y)
      if(i===line) drawCaretBar(ctx,27+cursorX-offset,y,14)
      ctx.restore()
    }
    text('ALPHA GRAPH  Edit tools',15,232,11,muted)
  }
}

export function runtimeStatus(run:ProgramRun):string {
  const {pending}=run
  if(run.status==='done')return 'Done'
  if(run.status==='stopped')return 'Stopped'
  if(pending?.kind==='pause')return 'Paused'
  if(pending?.kind==='input')return pending.label+' '+inputText(pending.draft)
  if(pending?.kind==='menu')return pending.title+' '+pending.options[pending.selected].title
  if(pending?.kind==='graphInput')return 'X='+pending.x+' Y='+pending.y
  if(pending?.kind==='wait')return 'Waiting'
  return 'Running'
}

export function paintProgramDrawing(ctx:CanvasRenderingContext2D,graphics:readonly ProgramGraphic[],w:WindowValues,modes:Modes,
  background:GraphFormat['background'],pen?:{x:string;y:string}):void {
  const left=15,top=45,width=plotWidth(modes),height=plotHeight(modes)
  const dx=Number(w.Xmax)-Number(w.Xmin),dy=Number(w.Ymax)-Number(w.Ymin)
  const map=([x,y]:[string,string],space:ProgramGraphic['space']):[number,number]=>space==='pixel'
    ?[left+Number(x)*width/pixelWidth,top+Number(y)*height/pixelHeight]
    :[left+(Number(x)-Number(w.Xmin))*width/dx,top+(Number(w.Ymax)-Number(y))*height/dy]
  ctx.save();ctx.beginPath();ctx.rect(left,top,width,height);ctx.clip()
  const paper=graphPaper(ctx,background)
  const palette=screenPalette(ctx)
  const fallback=palette===modernScreen&&background==='Light'?'#20291F':
    contrastRatio(palette.text,paper)>=4.5?palette.text:modernScreen.text
  ctx.lineWidth=1.2
  for(const item of graphics) {
    const points=item.points.map(point=>map(point,item.space)),[x,y]=points[0]
    ctx.strokeStyle=ctx.fillStyle=programColors[item.color]
    ctx.beginPath()
    if(item.type==='line'||item.type==='path') {
      ctx.moveTo(x,y)
      for(const [nextX,nextY] of points.slice(1))ctx.lineTo(nextX,nextY)
      if(item.fill) {ctx.globalAlpha=.44;ctx.fill();ctx.globalAlpha=1}
      else ctx.stroke()
    } else if(item.type==='circle') {
      const radius=Number(item.radius)
      ctx.ellipse(x,y,Math.abs(radius*width/dx),Math.abs(radius*height/dy),0,0,Math.PI*2);ctx.stroke()
    } else if(item.type==='text') {
      setScreenFont(ctx,11)
      if (contrastRatio(programColors[item.color],paper)<4.5) ctx.fillStyle=fallback
      ctx.fillText(item.label??'',x,y+10)
    } else if(item.mark===2) {
      ctx.moveTo(x-3,y);ctx.lineTo(x+3,y);ctx.moveTo(x,y-3);ctx.lineTo(x,y+3);ctx.stroke()
    } else if(item.mark===1)ctx.strokeRect(x-2.5,y-2.5,5,5)
    else ctx.fillRect(Math.round(x),Math.round(y),1.5,1.5)
  }
  if(pen) {
    const [x,y]=map([pen.x,pen.y],'graph')
    ctx.strokeStyle=modes.screenTheme==='MODERN LIGHT'&&background==='Dark'?modernScreen.accent:palette.accent;ctx.beginPath()
    ctx.moveTo(x-5,y);ctx.lineTo(x+5,y);ctx.moveTo(x,y-5);ctx.lineTo(x,y+5);ctx.stroke()
  }
  ctx.restore()
}
